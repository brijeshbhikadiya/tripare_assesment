import { getDatabase, queryRows } from './database';
import { asNumber, asString, isRecord, safeJsonParse } from '../utils/guards';

export type SyncResult = 'ok' | 'partial' | 'error';

export interface PersistedSyncMeta {
  /** Last time ALL pages synced successfully — this drives "Last synced X ago". */
  lastSyncedAt: number | null;
  lastAttemptAt: number | null;
  lastResult: SyncResult | null;
  lastError: string | null;
  failedPages: number[];
}

export const EMPTY_SYNC_META: PersistedSyncMeta = {
  lastSyncedAt: null,
  lastAttemptAt: null,
  lastResult: null,
  lastError: null,
  failedPages: [],
};

const isSyncResult = (v: unknown): v is SyncResult => v === 'ok' || v === 'partial' || v === 'error';

export async function loadSyncMeta(): Promise<PersistedSyncMeta> {
  const rows = await queryRows("SELECT value FROM sync_meta WHERE key = 'sync'");
  const row = rows[0];
  const parsed = isRecord(row) ? safeJsonParse(asString(row.value)) : null;
  if (!isRecord(parsed)) {
    return EMPTY_SYNC_META;
  }
  return {
    lastSyncedAt: asNumber(parsed.lastSyncedAt),
    lastAttemptAt: asNumber(parsed.lastAttemptAt),
    lastResult: isSyncResult(parsed.lastResult) ? parsed.lastResult : null,
    lastError: asString(parsed.lastError),
    failedPages: Array.isArray(parsed.failedPages)
      ? parsed.failedPages.map(asNumber).filter((n): n is number => n !== null)
      : [],
  };
}

export async function saveSyncMeta(meta: PersistedSyncMeta): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    "INSERT INTO sync_meta (key, value) VALUES ('sync', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [JSON.stringify(meta)],
  );
}
