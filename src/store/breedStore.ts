/**
 * Zustand store — the normalized in-memory cache the UI reads from.
 *
 *   breedsById      full records (detail screen)
 *   summariesById   slim projections (list rows) — object identity is preserved for unchanged
 *                   breeds, so memoized rows don't re-render after a sync
 *   allIds          ids sorted by name
 *   groupsById      breed groups (section headers + filter chips)
 *   sync / network  status that drives the banner and sync triggers
 *
 * Writes come from the sync engine (after SQLite commits), never directly from components.
 */
import { create } from 'zustand';

import { toSummary } from '../api/normalize';
import { EMPTY_SYNC_META, type PersistedSyncMeta } from '../db/syncMetaRepository';
import type { Breed, BreedGroup, BreedSummary } from '../domain/types';

export interface SyncState extends PersistedSyncMeta {
  isSyncing: boolean;
  progress: { done: number; total: number } | null;
}

export interface NetworkState {
  /** null = unknown yet (treated as "try") */
  isOnline: boolean | null;
  /** cellular / metered — skips bulk image prefetch & large images */
  isExpensive: boolean;
}

interface BreedStoreState {
  hydrated: boolean;
  breedsById: Record<string, Breed>;
  summariesById: Record<string, BreedSummary>;
  allIds: string[];
  groupsById: Record<string, BreedGroup>;
  sync: SyncState;
  network: NetworkState;

  hydrate(input: { breeds: readonly Breed[]; groups: readonly BreedGroup[]; meta: PersistedSyncMeta }): void;
  upsertBreeds(breeds: readonly Breed[]): void;
  removeBreeds(ids: readonly string[]): void;
  setGroups(groups: readonly BreedGroup[]): void;
  patchSync(patch: Partial<SyncState>): void;
  setNetwork(network: NetworkState): void;
}

const sortIds = (summaries: Record<string, BreedSummary>): string[] =>
  Object.values(summaries)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => s.id);

const indexGroups = (groups: readonly BreedGroup[]): Record<string, BreedGroup> =>
  Object.fromEntries(groups.map((g) => [g.id, g]));

/** Fill missing breed.groupId from /groups relationships (the source data is inconsistent). */
const withGroupFallback = (breed: Breed, groupsById: Record<string, BreedGroup>): Breed => {
  if (breed.groupId !== null) return breed;
  const owner = Object.values(groupsById).find((g) => g.breedIds.includes(breed.id));
  return owner ? { ...breed, groupId: owner.id } : breed;
};

export const useBreedStore = create<BreedStoreState>()((set, get) => ({
  hydrated: false,
  breedsById: {},
  summariesById: {},
  allIds: [],
  groupsById: {},
  sync: { ...EMPTY_SYNC_META, isSyncing: false, progress: null },
  network: { isOnline: null, isExpensive: false },

  hydrate({ breeds, groups, meta }) {
    const groupsById = indexGroups(groups);
    const breedsById: Record<string, Breed> = {};
    const summariesById: Record<string, BreedSummary> = {};
    for (const raw of breeds) {
      const b = withGroupFallback(raw, groupsById);
      breedsById[b.id] = b;
      summariesById[b.id] = toSummary(b);
    }
    set((s) => ({
      hydrated: true,
      breedsById,
      summariesById,
      allIds: sortIds(summariesById),
      groupsById,
      sync: { ...s.sync, ...meta },
    }));
  },

  upsertBreeds(incoming) {
    if (incoming.length === 0) return;
    const { breedsById, summariesById, groupsById } = get();
    const nextBreeds = { ...breedsById };
    const nextSummaries = { ...summariesById };
    let orderChanged = false;
    for (const raw of incoming) {
      const b = withGroupFallback(raw, groupsById);
      const prev = summariesById[b.id];
      nextBreeds[b.id] = b;
      const summary = toSummary(b);
      // keep the old object when nothing visible changed → memoized rows skip re-render
      const same = prev !== undefined && JSON.stringify(prev) === JSON.stringify(summary);
      nextSummaries[b.id] = same ? prev : summary;
      if (prev === undefined || prev.name !== summary.name) orderChanged = true;
    }
    set((s) => ({
      breedsById: nextBreeds,
      summariesById: nextSummaries,
      allIds: orderChanged ? sortIds(nextSummaries) : s.allIds,
    }));
  },

  removeBreeds(ids) {
    if (ids.length === 0) return;
    const drop = new Set(ids);
    set((s) => {
      const breedsById = Object.fromEntries(Object.entries(s.breedsById).filter(([id]) => !drop.has(id)));
      const summariesById = Object.fromEntries(Object.entries(s.summariesById).filter(([id]) => !drop.has(id)));
      return { breedsById, summariesById, allIds: s.allIds.filter((id) => !drop.has(id)) };
    });
  },

  setGroups(groups) {
    if (groups.length === 0) return;
    const groupsById = indexGroups(groups);
    set({ groupsById });
    // re-apply fallback for breeds that arrived without a group relationship
    const orphans = Object.values(get().breedsById).filter((b) => b.groupId === null);
    if (orphans.length > 0) get().upsertBreeds(orphans);
  },

  patchSync(patch) {
    set((s) => ({ sync: { ...s.sync, ...patch } }));
  },

  setNetwork(network) {
    const prev = get().network;
    if (prev.isOnline !== network.isOnline || prev.isExpensive !== network.isExpensive) set({ network });
  },
}));
