/** App-wide singletons wired from env. Tests build their own instances instead. */
import { createDogApi } from './dogApi';
import { createHttpClient } from './http';
import { env } from '../config/env';

export const httpClient = createHttpClient({
  timeoutMs: env.requestTimeoutMs,
  maxRetries: env.maxRetries,
});

export const dogApi = createDogApi(httpClient, env.apiBaseUrl);
