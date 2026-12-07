import type { NumericRange } from '../domain/types';

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** {min: 12, max: 15}, 'yrs' → "12–15 yrs"; handles one-sided and missing ranges. */
export function formatRange(range: NumericRange, unit: string): string {
  const { min, max } = range;
  if (min === null && max === null) return 'Unknown';
  if (min !== null && max !== null) return min === max ? `${fmt(min)} ${unit}` : `${fmt(min)}–${fmt(max)} ${unit}`;
  const only = (min ?? max) as number;
  return `${fmt(only)} ${unit}`;
}

/** Lower-case, strip diacritics, collapse whitespace — used for search on both sides. */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Last synced 2 hours ago" helper. Pure: pass `now` for testability. */
export function formatRelativeTime(timestamp: number, now: number): string {
  const diffSec = Math.max(0, Math.round((now - timestamp) / 1000));
  if (diffSec < 45) return 'just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? '' : 's'} ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr === 1 ? '' : 's'} ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
}
