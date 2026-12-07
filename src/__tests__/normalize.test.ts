import { normalizeBreed, normalizeGroup, normalizeImage, toSummary } from '../api/normalize';

const messy = {
  id: 'b-beagle',
  type: 'breed',
  attributes: {
    name: '  Beagle ',
    description: 'Merry hound',
    life: { min: '12', max: 15 },
    male_weight: { min: 10, max: 11 },
    female_weight: { min: 10, max: 9 }, // reversed in source
    male_height: { min: 36, max: 41 },
    hypoallergenic: 'no',
    other_names: 'English Beagle, Small hound, english beagle',
    coat: { length: 'Short', type: 'Smooth, dense' },
    origin: { era: '1830s', region: 'Europe', country: 'England' },
    kennel_clubs: ['AKC', { name: 'FCI' }, ''],
    traits: { energy: '4', good_with_children: 5, exercise_minutes: 60, barking: 9, drooling: 'n/a' },
    temperament: ['Friendly', 'Curious', 3, null],
    images: [
      { id: 'i1', thumb: 'https://x.test/t1.jpg', medium: 'https://x.test/m1.jpg', large: 'https://x.test/l1.jpg', author: 'Jane', license: 'CC BY 2.0', source: 'https://flickr.test/1' },
      { urls: { medium: { url: 'https://x.test/m2.jpg' } }, attribution: { author: 'Bob' } },
      'not a url',
      null,
      { thumb: 'https://x.test/t1b.jpg', medium: 'https://x.test/m1.jpg' }, // duplicate medium → dropped
    ],
  },
  relationships: { group: { data: { id: 'g-hound', type: 'group' } } },
};

describe('normalizeBreed', () => {
  const breed = normalizeBreed(messy);

  it('parses a messy record without throwing', () => {
    expect(breed).not.toBeNull();
  });

  it('trims strings, coerces numbers and fixes reversed ranges', () => {
    expect(breed?.name).toBe('Beagle');
    expect(breed?.life).toEqual({ min: 12, max: 15 });
    expect(breed?.femaleWeight).toEqual({ min: 9, max: 10 });
    expect(breed?.hypoallergenic).toBe(false);
  });

  it('splits, trims and de-duplicates name lists', () => {
    expect(breed?.otherNames).toEqual(['English Beagle', 'Small hound']);
    expect(breed?.kennelClubs).toEqual(['AKC', 'FCI']);
    expect(breed?.temperament).toEqual(['Friendly', 'Curious', '3']);
  });

  it('normalizes coat, origin and group', () => {
    expect(breed?.coatLength).toBe('short');
    expect(breed?.coatType).toBe('Smooth, dense');
    expect(breed?.origin).toEqual({ era: '1830s', region: 'Europe', country: 'England' });
    expect(breed?.groupId).toBe('g-hound');
  });

  it('clamps trait scores and keeps exercise minutes as minutes', () => {
    expect(breed?.traits.energy).toBe(4);
    expect(breed?.traits.barking).toBe(5);
    expect(breed?.traits.exercise_minutes).toBe(60);
    expect(breed?.traits.drooling).toBeUndefined();
  });

  it('keeps valid images, fills missing variants, keeps attribution, drops junk/duplicates', () => {
    expect(breed?.images).toHaveLength(2);
    expect(breed?.images[0]).toMatchObject({ author: 'Jane', license: 'CC BY 2.0', source: 'flickr.test', sourceUrl: 'https://flickr.test/1' });
    expect(breed?.images[1]).toMatchObject({
      thumb: 'https://x.test/m2.jpg',
      medium: 'https://x.test/m2.jpg',
      large: 'https://x.test/m2.jpg',
      author: 'Bob',
    });
  });

  it('returns null when id or name is missing, and tolerates missing attributes', () => {
    expect(normalizeBreed({ id: 'x', attributes: {} })).toBeNull();
    expect(normalizeBreed({ attributes: { name: 'No id' } })).toBeNull();
    expect(normalizeBreed(null)).toBeNull();
    const bare = normalizeBreed({ id: 'y', attributes: { name: 'Bare' } });
    expect(bare).toMatchObject({ name: 'Bare', images: [], traits: {}, coatLength: 'unknown', groupId: null });
  });

  it('uses the group fallback map when the relationship is missing', () => {
    const b = normalizeBreed({ id: 'z', attributes: { name: 'Zed' } }, new Map([['z', 'g-toy']]));
    expect(b?.groupId).toBe('g-toy');
  });
});

describe('normalizeImage', () => {
  it('accepts a bare URL string', () => {
    expect(normalizeImage('https://x.test/a.jpg', 0)).toMatchObject({ thumb: 'https://x.test/a.jpg', large: 'https://x.test/a.jpg' });
  });
  it('rejects records without any URL', () => {
    expect(normalizeImage({ author: 'nobody' }, 0)).toBeNull();
  });
});

describe('normalizeGroup', () => {
  it('reads name and related breed ids', () => {
    expect(
      normalizeGroup({ id: 'g1', attributes: { name: 'Toy' }, relationships: { breeds: { data: [{ id: 'a' }, { id: 'b' }, {}] } } }),
    ).toEqual({ id: 'g1', name: 'Toy', breedIds: ['a', 'b'] });
  });
});

describe('toSummary', () => {
  it('pre-computes search text, size band, trait shortcuts and the meta line', () => {
    const b = normalizeBreed(messy);
    if (b === null) throw new Error('fixture failed');
    const s = toSummary(b);
    expect(s.searchText).toBe('beagle english beagle small hound');
    expect(s.sizeBand).toBe('medium'); // mean of midpoints 10.5 and 9.5 = 10 kg → medium (small < 10)
    expect(s.goodWithChildren).toBe(5);
    expect(s.temperamentKeys).toEqual(['friendly', 'curious', '3']);
    expect(s.thumbUrl).toBe('https://x.test/t1.jpg');
    expect(s.metaLine).toBe('Medium · Short coat · 12–15 yrs');
  });
});
