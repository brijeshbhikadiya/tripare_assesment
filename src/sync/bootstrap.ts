/**
 * Cold start: read everything from SQLite into the store BEFORE any network call.
 * This is what makes "<3 s to interactive with cached data" hold regardless of connectivity.
 * Never throws — a broken DB degrades to network-only mode instead of a crash.
 */
import { loadBreeds, loadGroups } from '../db/breedRepository';
import { EMPTY_SYNC_META, loadSyncMeta } from '../db/syncMetaRepository';
import { thumbnailCache } from '../images/thumbnailCache';
import { useBreedStore } from '../store/breedStore';
import { errorMessage } from '../utils/guards';

export async function bootstrap(): Promise<void> {
  const t0 = Date.now();
  try {
    const [loaded, groups, meta] = await Promise.all([
      loadBreeds(),
      loadGroups(),
      loadSyncMeta(),
      thumbnailCache.init().catch((e: unknown) => console.warn('[bootstrap] thumb cache', errorMessage(e))),
    ]);
    if (loaded.corruptRows > 0) console.warn(`[bootstrap] skipped ${loaded.corruptRows} corrupt rows`);
    useBreedStore.getState().hydrate({ breeds: loaded.breeds, groups, meta });
    if (__DEV__) console.info(`[perf] hydrated ${loaded.breeds.length} breeds from SQLite in ${Date.now() - t0} ms`);
  } catch (error: unknown) {
    console.error('[bootstrap] local cache unavailable, continuing network-only', error);
    useBreedStore.getState().hydrate({ breeds: [], groups: [], meta: EMPTY_SYNC_META });
  }
}
