import { create } from 'zustand';

import { EMPTY_FILTERS, type BreedFilters, type HypoFilter, type TraitFilterKey } from '../domain/filtering';
import type { CoatLength, SizeBand } from '../domain/types';

interface FilterStoreState {
  query: string;
  filters: BreedFilters;
  setQuery(query: string): void;
  toggleGroup(groupId: string): void;
  toggleSize(size: SizeBand): void;
  toggleCoat(coat: CoatLength): void;
  setHypoallergenic(value: HypoFilter): void;
  setMinTrait(key: TraitFilterKey, min: number | null): void;
  toggleTemperament(key: string): void;
  clearFilters(): void;
}

const toggle = <T>(list: readonly T[], value: T): T[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

export const useFilterStore = create<FilterStoreState>()((set) => ({
  query: '',
  filters: EMPTY_FILTERS,
  setQuery: (query) => set({ query }),
  toggleGroup: (id) => set((s) => ({ filters: { ...s.filters, groupIds: toggle(s.filters.groupIds, id) } })),
  toggleSize: (size) => set((s) => ({ filters: { ...s.filters, sizes: toggle(s.filters.sizes, size) } })),
  toggleCoat: (coat) => set((s) => ({ filters: { ...s.filters, coats: toggle(s.filters.coats, coat) } })),
  setHypoallergenic: (value) => set((s) => ({ filters: { ...s.filters, hypoallergenic: value } })),
  setMinTrait: (key, min) =>
    set((s) => {
      const minTraits = { ...s.filters.minTraits };
      if (min === null) delete minTraits[key];
      else minTraits[key] = min;
      return { filters: { ...s.filters, minTraits } };
    }),
  toggleTemperament: (key) =>
    set((s) => ({ filters: { ...s.filters, temperaments: toggle(s.filters.temperaments, key) } })),
  clearFilters: () => set({ filters: EMPTY_FILTERS }),
}));
