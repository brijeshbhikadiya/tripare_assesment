import {
  HttpError,
  TimeoutError,
  computeBackoffDelay,
  createHttpClient,
  isRetryableError,
  parseRetryAfter,
  type FetchLike,
  type HttpResponseLike,
} from '../api/http';

const response = (status: number, body: unknown = {}, headers: Record<string, string> = {}): HttpResponseLike => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  json: async () => body,
});

function setup(responses: (HttpResponseLike | Error)[]) {
  const queue = [...responses];
  const fetchImpl = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(async () => {
    const next = queue.shift();
    if (next === undefined) throw new Error('no more responses');
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = jest.fn(async (_ms: number) => undefined);
  const client = createHttpClient({ timeoutMs: 1_000, maxRetries: 3, baseDelayMs: 100, maxDelayMs: 1_000, fetchImpl, sleep, random: () => 0.5 });
  return { client, fetchImpl, sleep };
}

describe('computeBackoffDelay', () => {
  it('grows exponentially with equal jitter and is capped', () => {
    expect(computeBackoffDelay(0, 100, 10_000, () => 0)).toBe(50);
    expect(computeBackoffDelay(0, 100, 10_000, () => 1)).toBe(100);
    expect(computeBackoffDelay(3, 100, 10_000, () => 0)).toBe(400);
    expect(computeBackoffDelay(20, 100, 1_000, () => 1)).toBe(1_000);
  });
});

describe('parseRetryAfter', () => {
  it('parses seconds and HTTP dates', () => {
    expect(parseRetryAfter('2')).toBe(2_000);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6_000);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('soon')).toBeNull();
  });
});

describe('isRetryableError', () => {
  it('retries transient failures only', () => {
    expect(isRetryableError(new HttpError(503, 'x'))).toBe(true);
    expect(isRetryableError(new HttpError(429, 'x'))).toBe(true);
    expect(isRetryableError(new HttpError(404, 'x'))).toBe(false);
    expect(isRetryableError(new TimeoutError(10))).toBe(true);
    expect(isRetryableError(new TypeError('Network request failed'))).toBe(true);
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    expect(isRetryableError(abort)).toBe(false);
  });
});

describe('createHttpClient.getJson', () => {
  it('retries 5xx with backoff then succeeds', async () => {
    const { client, fetchImpl, sleep } = setup([response(500), response(502), response(200, { ok: 1 })]);
    await expect(client.getJson('https://api.test/x')).resolves.toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([75, 150]); // attempt 0 & 1 with random=0.5
  });

  it('retries network errors', async () => {
    const { client, fetchImpl } = setup([new TypeError('Network request failed'), response(200, [1])]);
    await expect(client.getJson('https://api.test/x')).resolves.toEqual([1]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does not retry a 404', async () => {
    const { client, fetchImpl } = setup([response(404)]);
    await expect(client.getJson('https://api.test/x')).rejects.toMatchObject({ status: 404 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('honours Retry-After on 429', async () => {
    const { client, sleep } = setup([response(429, {}, { 'retry-after': '1' }), response(200, {})]);
    await client.getJson('https://api.test/x');
    expect(sleep).toHaveBeenCalledWith(1_000);
  });

  it('gives up after maxRetries and surfaces the last error', async () => {
    const { client, fetchImpl } = setup([response(500), response(500), response(500), response(503)]);
    await expect(client.getJson('https://api.test/x')).rejects.toBeInstanceOf(HttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(4); // 1 + 3 retries
  });

  it('converts a hung request into a TimeoutError', async () => {
    jest.useFakeTimers();
    const fetchImpl: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const e = new Error('aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });
    const client = createHttpClient({ timeoutMs: 500, maxRetries: 0, fetchImpl });
    const pending = client.getJson('https://api.test/slow');
    jest.advanceTimersByTime(500);
    await expect(pending).rejects.toBeInstanceOf(TimeoutError);
    jest.useRealTimers();
  });
});
