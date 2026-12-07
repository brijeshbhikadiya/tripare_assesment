/**
 * Performance guarantees that can be checked without a device:
 *  1. Unchanged breeds keep the SAME summary object after a sync → memoized rows don't re-render.
 *  2. Search + filter + sectioning over 283 rows fits easily inside one 16.7 ms frame.
 *  3. The benchmark pass/fail rule matches the 60 fps target.
 * Real FPS still has to be measured on a release build (docs/PERFORMANCE.md).
 */
import { rawBreed, summary } from './fixtures';
import { normalizeBreed } from '../api/normalize';
import { EMPTY_FILTERS, buildListItems, filterBreeds } from '../domain/filtering';
import type { Breed, BreedGroup, BreedSummary } from '../domain/types';
import { FPS_TARGET, summarizeBenchmark } from '../perf/benchmarkVerdict';

import { useBreedStore } from '../store/breedStore';

// The store module imports the SQLite repository; stub the native driver so Jest can load it.
// (babel-jest hoists jest.mock above the imports, so the stub is in place before the store loads.)
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn() }));

const FRAME_MS = 1000 / 60;

const makeBreed = (i: number, name = `Breed ${i}`): Breed => {
  const b = normalizeBreed(rawBreed(`b${i}`, name));
  if (b === null) {
    throw new Error('fixture');
  }
  return b;
};

describe('re-render avoidance (store identity)', () => {
  beforeEach(() => {
    useBreedStore.setState({ breedsById: {}, summariesById: {}, allIds: [], groupsById: {} });
  });

  it('keeps summary object identity for unchanged breeds across a sync', () => {
    const breeds = Array.from({ length: 283 }, (_, i) => makeBreed(i));
    useBreedStore.getState().upsertBreeds(breeds);
    const before = useBreedStore.getState().summariesById;
    const idsBefore = useBreedStore.getState().allIds;

    // simulate a background sync returning identical data (new objects, same content)
    useBreedStore.getState().upsertBreeds(Array.from({ length: 283 }, (_, i) => makeBreed(i)));
    const after = useBreedStore.getState().summariesById;

    for (const id of Object.keys(before)) {
      expect(after[id]).toBe(before[id]); // same reference → React.memo row skips render
    }
    expect(useBreedStore.getState().allIds).toBe(idsBefore); // no re-sort when names unchanged
  });

  it('replaces only the summaries that actually changed', () => {
    useBreedStore.getState().upsertBreeds([makeBreed(1), makeBreed(2)]);
    const before = useBreedStore.getState().summariesById;
    useBreedStore.getState().upsertBreeds([makeBreed(1), makeBreed(2, 'Renamed')]);
    const after = useBreedStore.getState().summariesById;
    expect(after.b1).toBe(before.b1);
    expect(after.b2).not.toBe(before.b2);
    expect(after.b2?.name).toBe('Renamed');
  });
});

describe('frame budget for list derivation', () => {
  const groups: Record<string, BreedGroup> = Object.fromEntries(
    ['Herding', 'Hound', 'Sporting', 'Terrier', 'Toy', 'Working', 'Non-Sporting', 'Miscellaneous', 'Foundation Stock Service'].map(
      (name, i) => [`g${i}`, { id: `g${i}`, name, breedIds: [] }],
    ),
  );
  const summaries: BreedSummary[] = Array.from({ length: 283 }, (_, i) =>
    summary({
      id: `b${i}`,
      name: `Breed ${String(i).padStart(3, '0')}`,
      searchText: `breed ${i} other name ${i % 17}`,
      groupId: `g${i % 9}`,
      sizeBand: (['small', 'medium', 'large', 'giant'] as const)[i % 4],
      goodWithChildren: i % 6,
    }),
  );

  /** Average ms per call over many iterations (Date.now has 1 ms resolution, so amortise). */
  const avgMs = (fn: () => void, runs = 200): number => {
    fn(); // warm-up (JIT)
    const t0 = Date.now();
    for (let r = 0; r < runs; r += 1) {
      fn();
    }
    return (Date.now() - t0) / runs;
  };

  it('search + filter + section-build for 283 rows takes well under one frame', () => {
    const ms = avgMs(() => {
      const filtered = filterBreeds(summaries, { ...EMPTY_FILTERS, sizes: ['small', 'large'], minTraits: { good_with_children: 3 } }, 'other name 1');
      buildListItems(filtered, groups);
    });
    // Generous bound so CI noise can't flake it; typical result is far below 1 ms.
    expect(ms).toBeLessThan(FRAME_MS / 2);
  });

  it('unfiltered full list (283 rows + 9 headers) builds well under one frame', () => {
    const ms = avgMs(() => buildListItems(filterBreeds(summaries, EMPTY_FILTERS, ''), groups));
    expect(ms).toBeLessThan(FRAME_MS / 2);
    expect(buildListItems(summaries, groups).items).toHaveLength(283 + 9);
  });
});

describe('benchmark verdict', () => {
  const js = (averageFPS: number, minFPS: number) => ({ js: { averageFPS, minFPS, maxFPS: 60 }, interrupted: false, suggestions: [] });

  it('passes at a steady 60 fps', () => {
    expect(summarizeBenchmark(js(59.8, 55)).passed).toBe(true);
  });
  it('fails on a low average or a deep dip', () => {
    expect(summarizeBenchmark(js(FPS_TARGET.average - 1, 50)).passed).toBe(false);
    expect(summarizeBenchmark(js(59, FPS_TARGET.minimum - 1)).passed).toBe(false);
  });
  it('fails when interrupted or without data', () => {
    expect(summarizeBenchmark({ ...js(60, 60), interrupted: true }).passed).toBe(false);
    expect(summarizeBenchmark({ interrupted: false, suggestions: [] }).passed).toBe(false);
  });
});
