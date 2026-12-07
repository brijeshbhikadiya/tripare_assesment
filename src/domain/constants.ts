import type { CoatLength, SizeBand, TraitKey } from './types';

/** Display order for breed-group sections and filter chips. */
export const GROUP_ORDER = [
  'Herding',
  'Hound',
  'Sporting',
  'Terrier',
  'Toy',
  'Working',
  'Non-Sporting',
  'Miscellaneous',
  'Foundation Stock Service',
] as const;

export const UNGROUPED_ID = '__ungrouped__';
export const UNGROUPED_LABEL = 'Other / Unclassified';

export const SIZE_BANDS: readonly SizeBand[] = ['small', 'medium', 'large', 'giant'];
export const COAT_LENGTHS: readonly CoatLength[] = ['short', 'medium', 'long', 'wire'];

export const SIZE_LABEL: Record<SizeBand, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  giant: 'Giant',
  unknown: 'Size unknown',
};

export const COAT_LABEL: Record<CoatLength, string> = {
  short: 'Short',
  medium: 'Medium',
  long: 'Long',
  wire: 'Wire',
  unknown: 'Unknown',
};

export interface TraitMeta {
  label: string;
  /** 'score' = 1–5 scale. 'minutes' = daily exercise minutes (NOT a 1–5 score). */
  kind: 'score' | 'minutes';
  max: number;
}

export const TRAIT_META: Record<TraitKey, TraitMeta> = {
  energy: { label: 'Energy', kind: 'score', max: 5 },
  barking: { label: 'Barking', kind: 'score', max: 5 },
  drooling: { label: 'Drooling', kind: 'score', max: 5 },
  grooming: { label: 'Grooming needs', kind: 'score', max: 5 },
  shedding: { label: 'Shedding', kind: 'score', max: 5 },
  trainability: { label: 'Trainability', kind: 'score', max: 5 },
  good_with_dogs: { label: 'Good with dogs', kind: 'score', max: 5 },
  exercise_minutes: { label: 'Daily exercise', kind: 'minutes', max: 120 },
  apartment_friendly: { label: 'Apartment friendly', kind: 'score', max: 5 },
  good_with_children: { label: 'Good with children', kind: 'score', max: 5 },
  good_with_strangers: { label: 'Good with strangers', kind: 'score', max: 5 },
};

/** Weight thresholds (kg) for derived size bands — upper bound exclusive. */
export const SIZE_WEIGHT_KG = { small: 10, medium: 25, large: 45 } as const;
/** Height fallback thresholds (cm) when weight is missing. */
export const SIZE_HEIGHT_CM = { small: 38, medium: 56, large: 66 } as const;
