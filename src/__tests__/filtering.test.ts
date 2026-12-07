import { summary } from './fixtures';
import { UNGROUPED_ID } from '../domain/constants';
import { EMPTY_FILTERS, buildListItems, countActiveFilters, filterBreeds, topTemperaments, type BreedFilters } from '../domain/filtering';
import type { BreedGroup } from '../domain/types';
import { normalizeSearchText } from '../utils/format';

const breeds = [
  summary({ id: 'a', name: 'Afghan Hound', groupId: 'g-hound', sizeBand: 'large', coatLength: 'long', goodWithChildren: 3 }),
  summary({ id: 'b', name: 'Beagle', searchText: 'beagle english beagle', groupId: 'g-hound', sizeBand: 'medium', goodWithChildren: 5 }),
  summary({ id: 'c', name: 'Chihuahua', groupId: 'g-toy', sizeBand: 'small', goodWithChildren: 1, goodWithDogs: 2 }),
  summary({ id: 'l', name: 'Löwchen', searchText: normalizeSearchText('Löwchen Little Lion Dog'), groupId: 'g-toy', sizeBand: 'small', coatLength: 'long', hypoallergenic: true, goodWithChildren: null }),
  summary({ id: 'p', name: 'Poodle', groupId: 'g-nonsport', sizeBand: 'medium', coatLength: 'medium', hypoallergenic: true, goodWithChildren: 5 }),
  summary({ id: 'x', name: 'Xoloitzcuintli', groupId: null, sizeBand: 'unknown', coatLength: 'unknown', hypoallergenic: null }),
];

const groups: Record<string, BreedGroup> = {
  'g-toy': { id: 'g-toy', name: 'Toy', breedIds: [] },
  'g-hound': { id: 'g-hound', name: 'Hound', breedIds: [] },
  'g-nonsport': { id: 'g-nonsport', name: 'Non-Sporting', breedIds: [] },
};

const ids = (list: { id: string }[]) => list.map((b) => b.id);
const withF = (patch: Partial<BreedFilters>): BreedFilters => ({ ...EMPTY_FILTERS, ...patch });

describe('filterBreeds', () => {
  it('returns everything with no query and no filters', () => {
    expect(filterBreeds(breeds, EMPTY_FILTERS, '')).toHaveLength(breeds.length);
  });

  it('searches name and other_names, case- and diacritic-insensitive', () => {
    expect(ids(filterBreeds(breeds, EMPTY_FILTERS, 'ENGLISH'))).toEqual(['b']);
    expect(ids(filterBreeds(breeds, EMPTY_FILTERS, 'lowchen'))).toEqual(['l']);
    expect(ids(filterBreeds(breeds, EMPTY_FILTERS, 'little lion'))).toEqual(['l']);
    expect(filterBreeds(breeds, EMPTY_FILTERS, 'zzz')).toEqual([]);
  });

  it('ORs within a category and ANDs across categories', () => {
    expect(ids(filterBreeds(breeds, withF({ sizes: ['small', 'large'] }), ''))).toEqual(['a', 'c', 'l']);
    expect(ids(filterBreeds(breeds, withF({ sizes: ['small'], coats: ['long'] }), ''))).toEqual(['l']);
    expect(ids(filterBreeds(breeds, withF({ groupIds: ['g-toy', 'g-nonsport'] }), ''))).toEqual(['c', 'l', 'p']);
  });

  it('supports filtering the ungrouped bucket', () => {
    expect(ids(filterBreeds(breeds, withF({ groupIds: [UNGROUPED_ID] }), ''))).toEqual(['x']);
  });

  it('hypoallergenic yes/no ignores unknowns', () => {
    expect(ids(filterBreeds(breeds, withF({ hypoallergenic: 'yes' }), ''))).toEqual(['l', 'p']);
    expect(ids(filterBreeds(breeds, withF({ hypoallergenic: 'no' }), ''))).toEqual(['a', 'b', 'c']);
  });

  it('trait thresholds are inclusive and exclude breeds without a score', () => {
    expect(ids(filterBreeds(breeds, withF({ minTraits: { good_with_children: 5 } }), ''))).toEqual(['b', 'p']);
    expect(ids(filterBreeds(breeds, withF({ minTraits: { good_with_children: 3, good_with_dogs: 3 } }), ''))).toEqual(['a', 'b', 'p', 'x']);
  });

  it('combines search with filters', () => {
    expect(ids(filterBreeds(breeds, withF({ groupIds: ['g-hound'] }), 'bea'))).toEqual(['b']);
  });
});

describe('countActiveFilters', () => {
  it('counts every active chip', () => {
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
    expect(countActiveFilters(withF({ sizes: ['small', 'giant'], hypoallergenic: 'yes', minTraits: { good_with_dogs: 4 } }))).toBe(4);
  });
});

describe('buildListItems', () => {
  it('groups by breed group in canonical order with sticky header indices', () => {
    const { items, stickyHeaderIndices } = buildListItems(breeds, groups);
    const titles = items.filter((i) => i.type === 'header').map((i) => (i.type === 'header' ? `${i.title}:${i.count}` : ''));
    // Hound before Toy before Non-Sporting (GROUP_ORDER), unclassified last
    expect(titles).toEqual(['Hound:2', 'Toy:2', 'Non-Sporting:1', 'Other / Unclassified:1']);
    expect(stickyHeaderIndices).toEqual([0, 3, 6, 8]);
    expect(items).toHaveLength(breeds.length + 4);
  });

  it('omits empty groups', () => {
    const { items } = buildListItems([breeds[2]!], groups);
    expect(items.map((i) => i.key)).toEqual(['h-g-toy', 'c']);
  });
});

describe('temperament filter', () => {
  const tagged = [
    summary({ id: 't1', name: 'One', temperamentKeys: ['friendly', 'intelligent'] }),
    summary({ id: 't2', name: 'Two', temperamentKeys: ['friendly'] }),
    summary({ id: 't3', name: 'Three', temperamentKeys: ['loyal', 'intelligent'] }),
    summary({ id: 't4', name: 'Four', temperamentKeys: [] }),
  ];

  it('requires every selected tag (narrowing)', () => {
    expect(ids(filterBreeds(tagged, withF({ temperaments: ['friendly'] }), ''))).toEqual(['t1', 't2']);
    expect(ids(filterBreeds(tagged, withF({ temperaments: ['friendly', 'intelligent'] }), ''))).toEqual(['t1']);
    expect(filterBreeds(tagged, withF({ temperaments: ['calm'] }), '')).toEqual([]);
  });

  it('counts toward active filters', () => {
    expect(countActiveFilters(withF({ temperaments: ['friendly', 'loyal'] }))).toBe(2);
  });

  it('ranks the most common tags first and keeps original casing', () => {
    const labels = new Map([['friendly', 'Friendly'], ['intelligent', 'Intelligent'], ['loyal', 'Loyal']]);
    expect(topTemperaments(tagged, labels)).toEqual([
      { key: 'friendly', label: 'Friendly', count: 2 },
      { key: 'intelligent', label: 'Intelligent', count: 2 },
      { key: 'loyal', label: 'Loyal', count: 1 },
    ]);
    expect(topTemperaments(tagged, labels, 1)).toHaveLength(1);
  });
});
