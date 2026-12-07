/**
 * Types for variables injected from `.env` by the `react-native-dotenv` Babel plugin.
 * Every value may be missing (no .env file, e.g. CI), so all are `string | undefined`.
 */
declare module '@env' {
  export const DOG_API_BASE_URL: string | undefined;
  export const REQUEST_TIMEOUT_MS: string | undefined;
  export const MAX_RETRIES: string | undefined;
  export const PAGE_CONCURRENCY: string | undefined;
  export const SYNC_STALE_MINUTES: string | undefined;
  export const IMAGE_CACHE_MAX_MB: string | undefined;
  export const ENABLE_BENCHMARK: string | undefined;
}
