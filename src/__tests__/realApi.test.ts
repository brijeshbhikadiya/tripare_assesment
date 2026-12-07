/**
 * Regression tests built from REAL Dog API v2 responses (trimmed), captured while running the app.
 * Each case pins down a way the live data differs from the brief / docs.
 */
import { createDogApi } from '../api/dogApi';
import type { HttpClient } from '../api/http';
import { decodeEntities, normalizeBreed, normalizeGroup, sourceLabel, toSummary } from '../api/normalize';
import { buildListItems, sortGroups, topTemperaments } from '../domain/filtering';
import type { BreedGroup } from '../domain/types';

/** Fails the test loudly instead of using a non-null assertion. */
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('fixture failed to normalise');
  return value;
}

/** Real record (Wire Fox Terrier) — wire is the coat TYPE, length is "medium". */
const wireFoxTerrier = {
  id: '5b631664-c346-4e2c-89c5-ee0b82cafa6f',
  type: 'breed',
  attributes: {
    name: 'Wire Fox Terrier',
    description: 'The Wire Fox Terrier is a small and energetic breed of dog…',
    life: { max: 15, min: 12 },
    male_weight: { max: 9, min: 8 },
    female_weight: { max: 8, min: 7 },
    hypoallergenic: false,
    male_height: { max: 39, min: 37 },
    female_height: { max: 37, min: 35 },
    origin: { era: '19th century', region: 'England', country: 'United Kingdom' },
    coat: { type: 'wire', colors: ['white', 'white & tan', 'white, black & tan'], length: 'medium' },
    traits: {
      energy: 5,
      barking: 4,
      drooling: 1,
      grooming: 4,
      shedding: 2,
      temperament: ['alert', 'bold', 'energetic', 'intelligent', 'independent', 'playful'],
      trainability: 3,
      good_with_dogs: 2,
      exercise_minutes: 60,
      apartment_friendly: 2,
      good_with_children: 3,
      good_with_strangers: 3,
    },
    other_names: ['Wire Hair Fox Terrier', 'Wirehaired Terrier', 'Fox Terrier'],
    recognized_by: ['AKC', 'FCI', 'UKC', 'KC', 'CKC'],
    images: [
      {
        id: '25b5297a-6147-44c6-869a-cde6d3f36231',
        url: 'https://images.dogapi.dog/b9jjnol7wm03imd8av6bd7pp8cse',
        thumb: 'https://images.dogapi.dog/o13b4azelby4s45ekggm2vma8pbd',
        medium: 'https://images.dogapi.dog/ofmhwywy2hgoa88z30hqm3og3ug7',
        large: 'https://images.dogapi.dog/vpwzs8eep7evj68y6g24og8yr1hr',
        attribution: {
          author: 'Duspivova',
          license: 'CC BY-SA 3.0',
          license_url: 'https://creativecommons.org/licenses/by-sa/3.0',
          source: 'wikimedia_commons',
          source_url: 'https://commons.wikimedia.org/wiki/File:Wera.JPG',
        },
      },
      {
        id: 'c65009a6-bc4e-4951-b560-9e841ae0a5ae',
        url: 'https://images.dogapi.dog/tabhd0ugc92xuirvqabu2rjjtvs8',
        thumb: 'https://images.dogapi.dog/m4ad1je9gv28ywdk4t65xsnlodxh',
        medium: 'https://images.dogapi.dog/0na1bmrw4fx8dosa1aq0we2uui85',
        large: 'https://images.dogapi.dog/yp0qwmagezgcx0bl9flznapfhz9c',
        attribution: { author: null, license: 'Public domain', license_url: null, source: 'wikimedia_commons', source_url: 'https://commons.wikimedia.org/wiki/File:Fox_Terrier_Wire_Puppy_2.jpg' },
      },
    ],
  },
  relationships: { group: { data: { id: '1bbf373b-1937-4e73-9863-45385daa4979', type: 'group' } } },
};

/** Real record (Xoloitzcuintli) — coat length "hairless", HTML entity in an author name. */
const xolo = {
  id: '43cdadb4-851b-4a3a-99c1-5f63d08d97f8',
  type: 'breed',
  attributes: {
    name: 'Xoloitzcuintli',
    life: { max: 18, min: 13 },
    male_weight: { max: 25, min: 14 },
    female_weight: { max: 25, min: 14 },
    hypoallergenic: true,
    coat: { type: 'hairless', colors: ['black', 'gray'], length: 'hairless' },
    traits: { temperament: ['calm', 'alert', 'loyal'], good_with_children: 4 },
    images: [
      {
        id: 'c8bb69fd-615c-458a-9b3d-93a54bffa491',
        thumb: 'https://images.dogapi.dog/iixrd0x7q6x66vt1qtwaorc7heru',
        medium: 'https://images.dogapi.dog/wet6sk7i2hu1sok1wktqmuw3pc7s',
        large: 'https://images.dogapi.dog/yxghgdr4ka6qmao386pcxny2abqd',
        attribution: { author: 'Alfredo&amp;Sara Aguirre', license: 'CC BY-SA 2.0', source: 'wikimedia_commons' },
      },
    ],
  },
  relationships: { group: { data: { id: '7f6ea988-366a-4e20-b4ba-4d04274fea61', type: 'group' } } },
};

/** Real /groups names (alphabetical, with "Group"/"Class" suffixes). */
const realGroupNames = [
  ['8000793f', 'Foundation Stock Service'],
  ['b8e4e89d', 'Herding Group'],
  ['be0147df', 'Hound Group'],
  ['d4b72541', 'Miscellaneous Class'],
  ['7f6ea988', 'Non-Sporting Group'],
  ['ab110192', 'Sporting Group'],
  ['1bbf373b', 'Terrier Group'],
  ['f56dc4b1', 'Toy Group'],
  ['56081cf0', 'Working Group'],
] as const;

describe('real API: groups', () => {
  const groups = realGroupNames
    .map(([id, name]) => normalizeGroup({ id, type: 'group', attributes: { name }, relationships: { breeds: { data: [] } } }))
    .filter((g): g is BreedGroup => g !== null);

  it('strips the "Group" / "Class" suffix', () => {
    expect(groups.map((g) => g.name)).toEqual([
      'Foundation Stock Service',
      'Herding',
      'Hound',
      'Miscellaneous',
      'Non-Sporting',
      'Sporting',
      'Terrier',
      'Toy',
      'Working',
    ]);
  });

  it('orders sections as the brief lists them (not alphabetically)', () => {
    expect(sortGroups(groups).map((g) => g.name)).toEqual([
      'Herding',
      'Hound',
      'Sporting',
      'Terrier',
      'Toy',
      'Working',
      'Non-Sporting',
      'Miscellaneous',
      'Foundation Stock Service',
    ]);
  });

  it('still orders correctly with un-cleaned cached names', () => {
    const raw: BreedGroup[] = [
      { id: 'a', name: 'Foundation Stock Service', breedIds: [] },
      { id: 'b', name: 'Toy Group', breedIds: [] },
      { id: 'c', name: 'Herding Group', breedIds: [] },
    ];
    expect(sortGroups(raw).map((g) => g.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('real API: breed records', () => {
  const wft = normalizeBreed(wireFoxTerrier);
  const x = normalizeBreed(xolo);

  it('treats coat.type "wire" as the Wire coat bucket even when length is medium', () => {
    expect(wft?.coatLength).toBe('wire');
    expect(toSummary(must(wft)).coatLength).toBe('wire');
  });

  it('maps hairless to the short bucket', () => {
    expect(x?.coatLength).toBe('short');
  });

  it('keeps coat colours and capitalises them', () => {
    expect(wft?.coatColors).toEqual(['White', 'White & tan', 'White, black & tan']);
  });

  it('reads temperament from traits and capitalises it consistently', () => {
    expect(wft?.temperament).toEqual(['Alert', 'Bold', 'Energetic', 'Intelligent', 'Independent', 'Playful']);
  });

  it('reads recognized_by as kennel clubs and origin era/region/country', () => {
    expect(wft?.kennelClubs).toEqual(['AKC', 'FCI', 'UKC', 'KC', 'CKC']);
    expect(wft?.origin).toEqual({ era: '19th century', region: 'England', country: 'United Kingdom' });
  });

  it('reads all 11 traits incl. exercise minutes', () => {
    expect(Object.keys(wft?.traits ?? {})).toHaveLength(11);
    expect(wft?.traits.exercise_minutes).toBe(60);
  });

  it('surfaces full attribution: author, license + link, readable source + link', () => {
    expect(wft?.images[0]).toMatchObject({
      author: 'Duspivova',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
      source: 'Wikimedia Commons',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Wera.JPG',
    });
  });

  it('handles a null author and missing license link', () => {
    expect(wft?.images[1]).toMatchObject({ author: null, license: 'Public domain', licenseUrl: null });
  });

  it('decodes HTML entities in attribution', () => {
    expect(x?.images[0]?.author).toBe('Alfredo&Sara Aguirre');
    expect(x?.images[0]?.sourceUrl).toBeNull();
  });

  it('builds temperament chips without case duplicates', () => {
    const summaries = [wft, x].filter((b) => b !== null).map((b) => toSummary(b));
    const labels = new Map([wft, x].flatMap((b) => (b ? b.temperament.map((t) => [t.toLowerCase(), t] as const) : [])));
    const alert = topTemperaments(summaries, labels).find((o) => o.key === 'alert');
    expect(alert).toEqual({ key: 'alert', label: 'Alert', count: 2 });
  });

  it('sections the list under the cleaned group name', () => {
    const groupsById = { '1bbf373b-1937-4e73-9863-45385daa4979': { id: '1bbf373b-1937-4e73-9863-45385daa4979', name: 'Terrier', breedIds: [] } };
    const { items } = buildListItems([toSummary(must(wft))], groupsById);
    expect(items[0]).toMatchObject({ type: 'header', title: 'Terrier', count: 1 });
  });
});

describe('real API: helpers', () => {
  it('sourceLabel', () => {
    expect(sourceLabel('wikimedia_commons')).toBe('Wikimedia Commons');
    expect(sourceLabel('https://www.flickr.com/photos/1')).toBe('flickr.com');
    expect(sourceLabel(null)).toBeNull();
  });
  it('decodeEntities', () => {
    expect(decodeEntities('a &amp; b &quot;c&quot; &#39;d&#39; &#x26;')).toBe('a & b "c" \'d\' &');
    expect(decodeEntities('&unknown;')).toBe('&unknown;');
  });
});

describe('real API: pagination (observed 283 records at 30/page, no `last` on some pages)', () => {
  const BASE = 'https://dogapi.dog/api/v2';
  const realPage = (page: number, count: number) => ({
    data: Array.from({ length: count }, (_, i) => ({ id: `p${page}-${i}`, type: 'breed', attributes: { name: `Breed ${page}-${i}` } })),
    // like the real API: pagination has current/records, but NO `last`, and links have no `last`
    meta: { pagination: { current: page, records: 283 } },
    links: { current: `${BASE}/breeds?page[number]=${page}` },
  });

  it('derives 10 pages from records ÷ page size and merges all 283', async () => {
    const client: HttpClient = {
      async getJson(url: string) {
        const page = Number(/page\[number\]=(\d+)/.exec(url)?.[1] ?? 1);
        return realPage(page, page < 10 ? 30 : 13);
      },
    };
    const result = await createDogApi(client, BASE).fetchAllBreeds({ concurrency: 3 });
    expect(result.totalPages).toBe(10);
    expect(result.items).toHaveLength(283);
    expect(result.failedPages).toEqual([]);
  });
});
