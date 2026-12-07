/** Pure sync decisions — unit-tested without SQLite, network or React. */
import type { SyncResult } from '../db/syncMetaRepository';

export type SyncTrigger = 'launch' | 'manual' | 'reconnect' | 'foreground';

export function isStale(lastSyncedAt: number | null, now: number, staleMs: number): boolean {
  return lastSyncedAt === null || now - lastSyncedAt >= staleMs;
}

/**
 * Automatic triggers run only when online (or unknown) AND the data is stale or the last
 * attempt was not fully successful. Manual pull-to-refresh always runs when online.
 */
export function shouldAutoSync(input: {
  trigger: SyncTrigger;
  isOnline: boolean | null;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  lastResult: SyncResult | null;
  now: number;
  staleMs: number;
}): boolean {
  if (input.isSyncing || input.isOnline === false) return false;
  if (input.trigger === 'manual') return true;
  return input.lastResult !== 'ok' || isStale(input.lastSyncedAt, input.now, input.staleMs);
}

/**
 * Guard against a "successful" response that is suspiciously small (e.g. an API bug returning
 * one page). We never prune the cache below half of what we already had.
 */
export function isSafeToPrune(receivedCount: number, cachedCount: number): boolean {
  if (receivedCount === 0) return false;
  return cachedCount === 0 || receivedCount >= cachedCount * 0.5;
}
