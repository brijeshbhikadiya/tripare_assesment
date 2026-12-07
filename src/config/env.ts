/**
 * Typed, validated access to environment variables.
 * Values come from `.env` via the `react-native-dotenv` Babel plugin (inlined at build time;
 * restart Metro with `--reset-cache` after editing .env). Missing values fall back to defaults.
 */
import {
  DOG_API_BASE_URL,
  ENABLE_BENCHMARK,
  IMAGE_CACHE_MAX_MB,
  MAX_RETRIES,
  PAGE_CONCURRENCY,
  REQUEST_TIMEOUT_MS,
  SYNC_STALE_MINUTES,
} from '@env';

const readPositiveNumber = (raw: string | undefined, fallback: number): number => {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  apiBaseUrl: (DOG_API_BASE_URL ?? 'https://dogapi.dog/api/v2').replace(/\/+$/, ''),
  requestTimeoutMs: readPositiveNumber(REQUEST_TIMEOUT_MS, 10_000),
  maxRetries: readPositiveNumber(MAX_RETRIES, 3),
  pageConcurrency: readPositiveNumber(PAGE_CONCURRENCY, 3),
  syncStaleMs: readPositiveNumber(SYNC_STALE_MINUTES, 360) * 60_000,
  imageCacheMaxBytes: readPositiveNumber(IMAGE_CACHE_MAX_MB, 60) * 1024 * 1024,
  /** Shows the "Benchmark" button on the list (FlashList auto-scroll + JS FPS). */
  enableBenchmark: ENABLE_BENCHMARK?.trim().toLowerCase() === 'true',
} as const;
