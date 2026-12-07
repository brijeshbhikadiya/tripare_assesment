import { deriveSizeBand, normalizeCoatLength } from '../domain/size';
import type { NumericRange } from '../domain/types';

const r = (min: number | null, max: number | null): NumericRange => ({ min, max });
const none = r(null, null);

describe('deriveSizeBand', () => {
  it.each([
    ['Chihuahua', r(1, 3), r(1, 3), 'small'],
    ['Beagle-ish', r(10, 12), r(9, 11), 'medium'],
    ['Labrador', r(29, 36), r(25, 32), 'large'],
    ['Mastiff', r(73, 100), r(54, 77), 'giant'],
  ] as const)('%s → %s', (_name, male, female, expected) => {
    expect(deriveSizeBand({ maleWeight: male, femaleWeight: female, maleHeight: none, femaleHeight: none })).toBe(expected);
  });

  it('uses one-sided ranges and a single sex when that is all we have', () => {
    expect(deriveSizeBand({ maleWeight: r(null, 50), femaleWeight: none, maleHeight: none, femaleHeight: none })).toBe('giant');
  });

  it('falls back to height when weight is missing', () => {
    expect(deriveSizeBand({ maleWeight: none, femaleWeight: none, maleHeight: r(60, 70), femaleHeight: none })).toBe('large');
  });

  it('returns unknown with no data instead of guessing', () => {
    expect(deriveSizeBand({ maleWeight: none, femaleWeight: none, maleHeight: none, femaleHeight: none })).toBe('unknown');
  });

  it('treats boundaries as exclusive upper bounds', () => {
    const at = (kg: number) => deriveSizeBand({ maleWeight: r(kg, kg), femaleWeight: none, maleHeight: none, femaleHeight: none });
    expect(at(9.9)).toBe('small');
    expect(at(10)).toBe('medium');
    expect(at(25)).toBe('large');
    expect(at(45)).toBe('giant');
  });
});

describe('normalizeCoatLength', () => {
  it.each([
    ['Short', 'short'],
    ['Smooth', 'short'],
    ['Hairless', 'short'],
    ['Medium-length', 'medium'],
    ['Long and silky', 'long'],
    ['Wiry', 'wire'],
    ['Rough', 'wire'],
    ['Curly', 'unknown'],
  ] as const)('%s → %s', (input, expected) => {
    expect(normalizeCoatLength(input)).toBe(expected);
  });

  it('handles null', () => {
    expect(normalizeCoatLength(null)).toBe('unknown');
  });
});
