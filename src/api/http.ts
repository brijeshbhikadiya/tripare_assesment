/**
 * Minimal JSON HTTP client: per-request timeout, cancellation, and
 * retry with exponential backoff + jitter (honours Retry-After on 429/503).
 * Dependencies (fetch, sleep, random) are injectable so the retry policy is unit-tested.
 */
import { sleep as realSleep } from '../utils/concurrency';

export class HttpError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;
  constructor(status: number, message: string, retryAfterMs: number | null = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`Request timed out after ${ms} ms`);
    this.name = 'TimeoutError';
  }
}

/** The subset of `Response` we use — lets tests pass tiny fakes without casts. */
export interface HttpResponseLike {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}

export type FetchLike = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<HttpResponseLike>;

export interface HttpClientOptions {
  timeoutMs: number;
  maxRetries: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export interface HttpClient {
  getJson(url: string, signal?: AbortSignal): Promise<unknown>;
}

/**
 * "Equal jitter" backoff: delay ∈ [exp/2, exp], exp = min(max, base·2^attempt).
 * Never zero (no hot loop), never synchronized across clients (no thundering herd).
 */
export function computeBackoffDelay(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  random: () => number = Math.random,
): number {
  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  return Math.round(exp / 2 + random() * (exp / 2));
}

export function parseRetryAfter(header: string | null, now: number = Date.now()): number | null {
  if (header === null) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

const isAbortError = (e: unknown): boolean => e instanceof Error && e.name === 'AbortError';

/** Retry: network failures, timeouts, 408, 429, 5xx. Never: other 4xx, user cancellation. */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof HttpError) return error.status === 408 || error.status === 429 || error.status >= 500;
  if (error instanceof TimeoutError) return true;
  if (isAbortError(error)) return false;
  return error instanceof TypeError || error instanceof Error; // RN surfaces offline as TypeError("Network request failed")
}

const defaultFetch: FetchLike = (url, init) => fetch(url, init);

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const {
    timeoutMs,
    maxRetries,
    baseDelayMs = 500,
    maxDelayMs = 8_000,
    fetchImpl = defaultFetch,
    sleep = realSleep,
    random = Math.random,
  } = options;

  const attemptOnce = async (url: string, outer?: AbortSignal): Promise<unknown> => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onOuterAbort = (): void => controller.abort();
    outer?.addEventListener('abort', onOuterAbort);

    try {
      const res = await fetchImpl(url, {
        signal: controller.signal,
        headers: { Accept: 'application/vnd.api+json, application/json' },
      });
      if (!res.ok) {
        throw new HttpError(res.status, `GET ${url} failed with ${res.status}`, parseRetryAfter(res.headers.get('retry-after')));
      }
      return await res.json();
    } catch (error: unknown) {
      if (timedOut) throw new TimeoutError(timeoutMs);
      throw error;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuterAbort);
    }
  };

  return {
    async getJson(url, signal) {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await attemptOnce(url, signal);
        } catch (error: unknown) {
          if (signal?.aborted || attempt >= maxRetries || !isRetryableError(error)) throw error;
          const hinted = error instanceof HttpError ? error.retryAfterMs : null;
          const delay = hinted !== null ? Math.min(hinted, maxDelayMs) : computeBackoffDelay(attempt, baseDelayMs, maxDelayMs, random);
          await sleep(delay);
        }
      }
    },
  };
}
