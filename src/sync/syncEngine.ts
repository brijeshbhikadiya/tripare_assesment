/**
 * Sync engine: API → SQLite → Zustand. Single-flight (concurrent requests share one run).
 *
 *   1. groups (small, non-fatal on failure)
 *   2. all breed pages; each page is committed to SQLite then merged into the store as it lands
 *   3. complete success  → prune deleted breeds, advance lastSyncedAt
 *      partial failure   → keep cached rows for failed pages, record failedPages, keep old lastSyncedAt
 *      page-1 / total failure → keep everything cached, record error
 *   4. warm the thumbnail cache in the background (unmetered networks only)
 */
import { isSafeToPrune, type SyncTrigger } from './syncPolicy';
import { dogApi } from '../api/client';
import type { DogApi } from '../api/dogApi';
import { env } from '../config/env';
import type { Breed } from '../domain/types';
import { deleteBreedsNotIn, replaceGroups, upsertBreeds } from '../db/breedRepository';
import { saveSyncMeta, type PersistedSyncMeta, type SyncResult } from '../db/syncMetaRepository';
import { thumbnailCache } from '../images/thumbnailCache';
import { useBreedStore } from '../store/breedStore';
import { errorMessage } from '../utils/guards';

let inFlight: Promise<SyncResult> | null = null;

export function requestSync(trigger: SyncTrigger, api: DogApi = dogApi): Promise<SyncResult> {
  if (inFlight !== null) return inFlight;
  inFlight = runSync(trigger, api).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runSync(trigger: SyncTrigger, api: DogApi): Promise<SyncResult> {
  const store = useBreedStore.getState;
  const startedAt = Date.now();
  const previous = store().sync;
  store().patchSync({ isSyncing: true, progress: null });
  if (__DEV__) console.info(`[sync] start (${trigger})`);

  let meta: PersistedSyncMeta;
  try {
    try {
      const groups = await api.fetchGroups();
      await replaceGroups(groups);
      store().setGroups(groups);
    } catch (error: unknown) {
      console.warn('[sync] groups failed, keeping cached groups', errorMessage(error));
    }

    let done = 0;
    const cachedCountBefore = store().allIds.length;
    // PERF: with an empty cache (first launch) render each page as it lands, so the list fills
    // progressively. With a warm cache the user may be scrolling: buffer pages and merge ONCE at
    // the end → one list re-render instead of one per page while a background sync completes mid-fling.
    const progressive = cachedCountBefore === 0;
    const buffered: Breed[] = [];
    const result = await api.fetchAllBreeds({
      concurrency: env.pageConcurrency,
      onPage: async (page) => {
        await upsertBreeds(page.items);
        const breeds = page.items.map((i) => i.breed);
        if (progressive) store().upsertBreeds(breeds);
        else buffered.push(...breeds);
        done += 1;
        store().patchSync({ progress: { done, total: page.lastPage } });
      },
    });
    store().upsertBreeds(buffered);

    if (result.droppedRecords > 0) console.warn(`[sync] dropped ${result.droppedRecords} malformed records`);

    if (result.failedPages.length === 0) {
      const keep = new Set(result.items.map((i) => i.breed.id));
      if (isSafeToPrune(keep.size, cachedCountBefore)) {
        const removed = await deleteBreedsNotIn(keep);
        store().removeBreeds(removed);
      }
      meta = { lastSyncedAt: startedAt, lastAttemptAt: startedAt, lastResult: 'ok', lastError: null, failedPages: [] };
    } else {
      meta = {
        lastSyncedAt: previous.lastSyncedAt,
        lastAttemptAt: startedAt,
        lastResult: 'partial',
        lastError: result.failedPages.map((f) => `page ${f.page}: ${f.message}`).join('; '),
        failedPages: result.failedPages.map((f) => f.page),
      };
    }
  } catch (error: unknown) {
    meta = {
      lastSyncedAt: previous.lastSyncedAt,
      lastAttemptAt: startedAt,
      lastResult: 'error',
      lastError: errorMessage(error),
      failedPages: [],
    };
  }

  store().patchSync({ ...meta, isSyncing: false, progress: null });
  await saveSyncMeta(meta).catch((e: unknown) => console.warn('[sync] could not persist meta', errorMessage(e)));
  if (__DEV__) console.info(`[sync] ${meta.lastResult} in ${Date.now() - startedAt} ms`);

  if (meta.lastResult !== 'error' && !store().network.isExpensive) {
    const thumbs = Object.values(store().summariesById)
      .map((s) => s.thumbUrl)
      .filter((u): u is string => u !== null);
    // PERF: start only when the JS thread is idle (RN 0.88 removed InteractionManager), so prefetch
    // never competes with rendering; `timeout` guarantees it eventually runs.
    requestIdleCallback(
      () => {
        void thumbnailCache.prefetch(thumbs);
      },
      { timeout: 5_000 },
    );
  }
  return meta.lastResult ?? 'error';
}
