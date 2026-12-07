/**
 * Pure search / filter / sectioning logic. No React, no store — trivially unit-testable.
 * 283 rows filter in well under 1 ms, so this runs in JS on every (debounced) change
 * instead of round-tripping to SQLite.
 */
import { GROUP_ORDER, UNGROUPED_ID, UNGROUPED_LABEL } from './constants';
import type { BreedGroup, BreedSummary, CoatLength, SizeBand } from './types';
import { normalizeSearchText } from '../utils/format';

export type TraitFilterKey = 'good_with_children' | 'good_with_dogs' | 'good_with_strangers';
export type HypoFilter = 'any' | 'yes' | 'no';

export interface BreedFilters {
  groupIds: string[];
  sizes: SizeBand[];
  coats: CoatLength[];
  hypoallergenic: HypoFilter;
  minTraits: Partial<Record<TraitFilterKey, number>>;
  /** lower-cased temperament tags; a breed must have ALL selected tags */
  temperaments: string[];
}

export const EMPTY_FILTERS: BreedFilters = {
  groupIds: [],
  sizes: [],
  coats: [],
  hypoallergenic: 'any',
  minTraits: {},
  temperaments: [],
};

export function countActiveFilters(f: BreedFilters): number {
  return (
    f.groupIds.length +
    f.sizes.length +
    f.coats.length +
    f.temperaments.length +
    (f.hypoallergenic === 'any' ? 0 : 1) +
    Object.values(f.minTraits).filter((v) => v !== undefined).length
  );
}

const traitValue = (s: BreedSummary, key: TraitFilterKey): number | null => {
  switch (key) {
    case 'good_with_children':
      return s.goodWithChildren;
    case 'good_with_dogs':
      return s.goodWithDogs;
    case 'good_with_strangers':
      return s.goodWithStrangers;
  }
};

/** OR within a category, AND across categories. Unknown trait scores never pass a threshold. */
export function matchesFilters(s: BreedSummary, f: BreedFilters): boolean {
  if (f.groupIds.length > 0 && !f.groupIds.includes(s.groupId ?? UNGROUPED_ID)) return false;
  if (f.sizes.length > 0 && !f.sizes.includes(s.sizeBand)) return false;
  if (f.coats.length > 0 && !f.coats.includes(s.coatLength)) return false;
  if (f.hypoallergenic === 'yes' && s.hypoallergenic !== true) return false;
  if (f.hypoallergenic === 'no' && s.hypoallergenic !== false) return false;
  // Temperament narrows: every selected tag must be present ("Friendly" AND "Intelligent").
  if (f.temperaments.length > 0 && !f.temperaments.every((t) => s.temperamentKeys.includes(t))) return false;
  for (const [key, min] of Object.entries(f.minTraits) as [TraitFilterKey, number | undefined][]) {
    if (min === undefined) continue;
    const value = traitValue(s, key);
    if (value === null || value < min) return false;
  }
  return true;
}

/** Every whitespace-separated token must appear in name/other_names. */
export function matchesQuery(s: BreedSummary, normalizedQuery: string): boolean {
  if (normalizedQuery === '') return true;
  return normalizedQuery.split(' ').every((token) => s.searchText.includes(token));
}

export function filterBreeds(
  summaries: readonly BreedSummary[],
  filters: BreedFilters,
  rawQuery: string,
): BreedSummary[] {
  const q = normalizeSearchText(rawQuery);
  return summaries.filter((s) => matchesQuery(s, q) && matchesFilters(s, filters));
}

export interface TemperamentOption {
  key: string;
  label: string;
  count: number;
}

/**
 * The most common temperament tags across the catalogue (for filter chips). The raw data has
 * well over a hundred distinct tags; offering only the frequent ones keeps the sheet usable.
 */
export function topTemperaments(
  breeds: readonly { temperamentKeys: readonly string[] }[],
  labels: ReadonlyMap<string, string>,
  limit = 24,
): TemperamentOption[] {
  const counts = new Map<string, number>();
  for (const b of breeds) for (const k of b.temperamentKeys) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, count]) => ({ key, count, label: labels.get(key) ?? key.charAt(0).toUpperCase() + key.slice(1) }));
}

export type ListItem =
  | { type: 'header'; key: string; groupId: string; title: string; count: number }
  | { type: 'breed'; key: string; summary: BreedSummary };

/** "Herding Group" / "Miscellaneous Class" → "Herding" / "Miscellaneous" (real API naming). */
export function shortGroupName(name: string): string {
  return name.replace(/\s+(group|class)$/i, '').trim();
}

export function groupRank(name: string): number {
  const short = shortGroupName(name).toLowerCase();
  const i = (GROUP_ORDER as readonly string[]).findIndex((g) => g.toLowerCase() === short);
  return i === -1 ? GROUP_ORDER.length : i;
}

/** Sort groups by the canonical order, then alphabetically for anything unexpected. */
export function sortGroups(groups: readonly BreedGroup[]): BreedGroup[] {
  return [...groups].sort((a, b) => groupRank(a.name) - groupRank(b.name) || a.name.localeCompare(b.name));
}

/**
 * Flatten filtered breeds into [header, row, row, header, row...] for a single FlashList
 * with sticky headers. Input is assumed already sorted by name.
 */
export function buildListItems(
  breeds: readonly BreedSummary[],
  groupsById: Readonly<Record<string, BreedGroup>>,
): { items: ListItem[]; stickyHeaderIndices: number[] } {
  const buckets = new Map<string, BreedSummary[]>();
  for (const b of breeds) {
    const gid = b.groupId !== null && groupsById[b.groupId] ? b.groupId : UNGROUPED_ID;
    const bucket = buckets.get(gid);
    if (bucket) bucket.push(b);
    else buckets.set(gid, [b]);
  }

  const orderedGroups = sortGroups(Object.values(groupsById));
  const order = [...orderedGroups.map((g) => g.id), UNGROUPED_ID];

  const items: ListItem[] = [];
  const stickyHeaderIndices: number[] = [];
  for (const gid of order) {
    const bucket = buckets.get(gid);
    if (!bucket || bucket.length === 0) continue;
    stickyHeaderIndices.push(items.length);
    items.push({
      type: 'header',
      key: `h-${gid}`,
      groupId: gid,
      title: groupsById[gid]?.name ?? UNGROUPED_LABEL,
      count: bucket.length,
    });
    for (const summary of bucket) items.push({ type: 'breed', key: summary.id, summary });
  }
  return { items, stickyHeaderIndices };
}
