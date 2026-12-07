/**
 * Type guards & coercers for untrusted data (API responses, SQLite rows, JSON).
 * The whole codebase uses `unknown` + these helpers instead of `any`.
 */
import type { NumericRange } from '../domain/types';

export type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/** Safely walk a nested path: getPath(x, ['a', 'b']) ≈ x?.a?.b */
export function getPath(source: unknown, path: readonly string[]): unknown {
  let current: unknown = source;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

/** Return the first non-null value among several candidate paths (handles API key drift). */
export function firstDefined(source: unknown, paths: readonly (readonly string[])[]): unknown {
  for (const path of paths) {
    const value = getPath(source, path);
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

export function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** Accepts 12, "12", "12.5 kg" → number. Rejects NaN/Infinity/garbage. */
export function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function asBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1 ? true : value === 0 ? false : null;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (['true', 'yes', 'y', '1'].includes(v)) return true;
    if (['false', 'no', 'n', '0'].includes(v)) return false;
  }
  return null;
}

/** Array of strings, array of {name}, or a comma/semicolon separated string → clean unique string[] */
export function asStringArray(value: unknown): string[] {
  let candidates: unknown[] = [];
  if (Array.isArray(value)) candidates = value;
  else if (typeof value === 'string') candidates = value.split(/[,;]/);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const str = asString(item) ?? asString(getPath(item, ['name']));
    if (str === null) continue;
    const key = str.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(str);
  }
  return out;
}

export function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim());
}

export const EMPTY_RANGE: NumericRange = { min: null, max: null };

/**
 * Accepts {min,max} | {low,high} | number | "10 - 20" and returns a sane range.
 * Swaps min/max if the source has them reversed; drops negatives.
 */
export function asRange(value: unknown): NumericRange {
  let min: number | null = null;
  let max: number | null = null;

  if (isRecord(value)) {
    min = asNumber(value.min ?? value.low ?? value.from);
    max = asNumber(value.max ?? value.high ?? value.to);
  } else if (typeof value === 'number') {
    min = asNumber(value);
    max = min;
  } else if (typeof value === 'string') {
    const nums = (value.match(/\d+(\.\d+)?/g) ?? []).map(Number).filter(Number.isFinite);
    min = nums[0] ?? null;
    max = nums[1] ?? min;
  }

  if (min !== null && min < 0) min = null;
  if (max !== null && max < 0) max = null;
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return { min, max };
}

export function safeJsonParse(text: string | null): unknown {
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return null;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown error';
}
