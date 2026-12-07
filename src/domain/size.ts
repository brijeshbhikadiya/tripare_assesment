import { SIZE_HEIGHT_CM, SIZE_WEIGHT_KG } from './constants';
import type { Breed, CoatLength, NumericRange, SizeBand } from './types';

const midpoint = (r: NumericRange): number | null => {
  if (r.min !== null && r.max !== null) return (r.min + r.max) / 2;
  return r.min ?? r.max;
};

/** Mean of the available male/female midpoints, or null when nothing is known. */
const representative = (ranges: readonly NumericRange[]): number | null => {
  const mids = ranges.map(midpoint).filter((n): n is number => n !== null && n > 0);
  if (mids.length === 0) return null;
  return mids.reduce((a, b) => a + b, 0) / mids.length;
};

export function bandFromWeightKg(kg: number): SizeBand {
  if (kg < SIZE_WEIGHT_KG.small) return 'small';
  if (kg < SIZE_WEIGHT_KG.medium) return 'medium';
  if (kg < SIZE_WEIGHT_KG.large) return 'large';
  return 'giant';
}

export function bandFromHeightCm(cm: number): SizeBand {
  if (cm < SIZE_HEIGHT_CM.small) return 'small';
  if (cm < SIZE_HEIGHT_CM.medium) return 'medium';
  if (cm < SIZE_HEIGHT_CM.large) return 'large';
  return 'giant';
}

/**
 * Derived size band. Weight is the primary signal (it is far more complete in the source data);
 * height is the fallback; 'unknown' is an honest answer rather than a guess.
 */
export function deriveSizeBand(
  breed: Pick<Breed, 'maleWeight' | 'femaleWeight' | 'maleHeight' | 'femaleHeight'>,
): SizeBand {
  const weight = representative([breed.maleWeight, breed.femaleWeight]);
  if (weight !== null) return bandFromWeightKg(weight);
  const height = representative([breed.maleHeight, breed.femaleHeight]);
  if (height !== null) return bandFromHeightCm(height);
  return 'unknown';
}

const WIRE = /wir(e|y)|rough|broken/;

/**
 * Real API shape: `coat: { type: "wire", length: "short" }`. "Wire" is a coat TYPE in the source,
 * but the brief's coat filter lists it next to lengths, so a wire-type coat wins over its length;
 * otherwise use the length, then fall back to the type ("long", "smooth"...).
 */
export function deriveCoatLength(length: string | null, type: string | null): CoatLength {
  if (type !== null && WIRE.test(type.toLowerCase())) return 'wire';
  const fromLength = normalizeCoatLength(length);
  return fromLength !== 'unknown' ? fromLength : normalizeCoatLength(type);
}

/** Map free-text coat descriptions onto the 4 filterable buckets. */
export function normalizeCoatLength(raw: string | null): CoatLength {
  if (raw === null) return 'unknown';
  const v = raw.toLowerCase();
  if (WIRE.test(v)) return 'wire';
  if (v.includes('long')) return 'long';
  if (v.includes('medium')) return 'medium';
  // "hairless" breeds are grouped with short: closest grooming profile for a user filtering by coat
  if (v.includes('short') || v.includes('smooth') || v.includes('hairless')) return 'short';
  return 'unknown';
}
