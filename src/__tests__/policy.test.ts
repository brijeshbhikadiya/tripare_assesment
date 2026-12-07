import { fileExtension, hashUrl, planEviction, shouldAutoLoadLarge } from '../images/imagePolicy';
import { isSafeToPrune, isStale, shouldAutoSync } from '../sync/syncPolicy';
import { formatRange, formatRelativeTime } from '../utils/format';
import { asBoolean, asRange, asStringArray } from '../utils/guards';

const HOUR = 3_600_000;

describe('sync policy', () => {
  const base = { isOnline: true, isSyncing: false, lastSyncedAt: 0, lastResult: 'ok' as const, now: HOUR, staleMs: 6 * HOUR };

  it('isStale', () => {
    expect(isStale(null, 0, 1)).toBe(true);
    expect(isStale(0, 5 * HOUR, 6 * HOUR)).toBe(false);
    expect(isStale(0, 6 * HOUR, 6 * HOUR)).toBe(true);
  });

  it('auto-syncs only when stale or the last attempt failed', () => {
    expect(shouldAutoSync({ ...base, trigger: 'launch' })).toBe(false);
    expect(shouldAutoSync({ ...base, trigger: 'launch', now: 7 * HOUR })).toBe(true);
    expect(shouldAutoSync({ ...base, trigger: 'reconnect', lastResult: 'partial' })).toBe(true);
    expect(shouldAutoSync({ ...base, trigger: 'foreground', lastResult: null })).toBe(true);
  });

  it('never syncs offline or while syncing; manual bypasses staleness', () => {
    expect(shouldAutoSync({ ...base, trigger: 'manual', isOnline: false })).toBe(false);
    expect(shouldAutoSync({ ...base, trigger: 'manual', isSyncing: true })).toBe(false);
    expect(shouldAutoSync({ ...base, trigger: 'manual' })).toBe(true);
    expect(shouldAutoSync({ ...base, trigger: 'launch', isOnline: null, lastResult: null })).toBe(true);
  });

  it('refuses to prune the cache on a suspiciously small response', () => {
    expect(isSafeToPrune(283, 283)).toBe(true);
    expect(isSafeToPrune(280, 283)).toBe(true);
    expect(isSafeToPrune(48, 283)).toBe(false);
    expect(isSafeToPrune(0, 0)).toBe(false);
    expect(isSafeToPrune(10, 0)).toBe(true);
  });
});

describe('image policy', () => {
  it('evicts least-recently-used entries down to 90% of the budget', () => {
    const entries = [
      { url: 'old', bytes: 40, lastAccess: 1 },
      { url: 'mid', bytes: 40, lastAccess: 2 },
      { url: 'new', bytes: 40, lastAccess: 3 },
    ];
    expect(planEviction(entries, 200)).toEqual([]);
    expect(planEviction(entries, 100)).toEqual(['old']); // 120 → 80 ≤ 90
    expect(planEviction(entries, 50)).toEqual(['old', 'mid']); // 120 → 40 ≤ 45
  });

  it('only auto-loads large images on unmetered connections', () => {
    expect(shouldAutoLoadLarge({ isOnline: true, isExpensive: false })).toBe(true);
    expect(shouldAutoLoadLarge({ isOnline: true, isExpensive: true })).toBe(false);
    expect(shouldAutoLoadLarge({ isOnline: false, isExpensive: false })).toBe(false);
  });

  it('builds stable file names', () => {
    expect(hashUrl('https://x/a.jpg')).toBe(hashUrl('https://x/a.jpg'));
    expect(hashUrl('https://x/a.jpg')).not.toBe(hashUrl('https://x/b.jpg'));
    expect(hashUrl('a')).toMatch(/^[0-9a-f]{8}$/);
    expect(fileExtension('https://x/a.PNG?w=200')).toBe('png');
    expect(fileExtension('https://x/a')).toBe('jpg');
  });
});

describe('formatting & guards', () => {
  it('formatRelativeTime', () => {
    expect(formatRelativeTime(0, 10_000)).toBe('just now');
    expect(formatRelativeTime(0, 60_000)).toBe('1 minute ago');
    expect(formatRelativeTime(0, 2 * HOUR)).toBe('2 hours ago');
    expect(formatRelativeTime(0, 72 * HOUR)).toBe('3 days ago');
    expect(formatRelativeTime(10_000, 0)).toBe('just now'); // clock skew
  });

  it('formatRange', () => {
    expect(formatRange({ min: 12, max: 15 }, 'yrs')).toBe('12–15 yrs');
    expect(formatRange({ min: 7.5, max: 7.5 }, 'kg')).toBe('7.5 kg');
    expect(formatRange({ min: null, max: 30 }, 'kg')).toBe('30 kg');
    expect(formatRange({ min: null, max: null }, 'kg')).toBe('Unknown');
  });

  it('asRange handles strings, numbers and junk', () => {
    expect(asRange('10 - 12 years')).toEqual({ min: 10, max: 12 });
    expect(asRange(5)).toEqual({ min: 5, max: 5 });
    expect(asRange({ low: 3, high: '4' })).toEqual({ min: 3, max: 4 });
    expect(asRange({ min: -1, max: 'x' })).toEqual({ min: null, max: null });
    expect(asRange(undefined)).toEqual({ min: null, max: null });
  });

  it('asBoolean / asStringArray', () => {
    expect(asBoolean('Yes')).toBe(true);
    expect(asBoolean(0)).toBe(false);
    expect(asBoolean('maybe')).toBeNull();
    expect(asStringArray('a; b , a')).toEqual(['a', 'b']);
    expect(asStringArray(42)).toEqual([]);
  });
});
