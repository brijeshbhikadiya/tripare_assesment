/** Domain model — what the UI consumes. Never the raw API shape. */

export interface NumericRange {
  min: number | null;
  max: number | null;
}

export type SizeBand = 'small' | 'medium' | 'large' | 'giant' | 'unknown';
export type CoatLength = 'short' | 'medium' | 'long' | 'wire' | 'unknown';

export const TRAIT_KEYS = [
  'energy',
  'barking',
  'drooling',
  'grooming',
  'shedding',
  'trainability',
  'good_with_dogs',
  'exercise_minutes',
  'apartment_friendly',
  'good_with_children',
  'good_with_strangers',
] as const;

export type TraitKey = (typeof TRAIT_KEYS)[number];
export type Traits = Partial<Record<TraitKey, number>>;

export interface BreedImage {
  id: string;
  thumb: string;
  medium: string;
  large: string;
  author: string | null;
  license: string | null;
  /** link to the license text, when the source provides one */
  licenseUrl: string | null;
  /** human label for where the photo comes from, e.g. "Wikimedia Commons" */
  source: string | null;
  /** link to the original photo page */
  sourceUrl: string | null;
}

export interface Origin {
  era: string | null;
  region: string | null;
  country: string | null;
}

/** Full, rich breed record — used by the detail screen. */
export interface Breed {
  id: string;
  name: string;
  description: string | null;
  otherNames: string[];
  groupId: string | null;
  life: NumericRange;
  maleWeight: NumericRange;
  femaleWeight: NumericRange;
  maleHeight: NumericRange;
  femaleHeight: NumericRange;
  hypoallergenic: boolean | null;
  coatLength: CoatLength;
  coatType: string | null;
  coatColors: string[];
  origin: Origin;
  kennelClubs: string[];
  traits: Traits;
  temperament: string[];
  images: BreedImage[];
}

/**
 * Slim, pre-computed projection rendered by list rows.
 * Rows never touch nested traits/images/origin — that's the core perf trade-off
 * (see docs/DECISIONS.md → "Payload richness vs row cost").
 */
export interface BreedSummary {
  id: string;
  name: string;
  /** lower-cased, diacritic-free "name + other names" used for search */
  searchText: string;
  groupId: string | null;
  sizeBand: SizeBand;
  coatLength: CoatLength;
  hypoallergenic: boolean | null;
  goodWithChildren: number | null;
  goodWithDogs: number | null;
  goodWithStrangers: number | null;
  /** lower-cased temperament tags, for the temperament filter */
  temperamentKeys: string[];
  thumbUrl: string | null;
  /** e.g. "Medium · Short coat · 12–15 yrs" — built once, not per render */
  metaLine: string;
}

export interface BreedGroup {
  id: string;
  name: string;
  breedIds: string[];
}
