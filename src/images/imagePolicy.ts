/**
 * Which image variant to use where — and when to upgrade.
 *
 *   List row        thumb   → persisted in our own LRU disk cache (works fully offline)
 *   Detail / gallery medium  → FastImage `immutable` (memory+disk) cache; thumb shown as placeholder meanwhile
 *   Fullscreen      large   → only on demand; auto on unmetered networks, tap-to-load on cellular;
 *                             FastImage `web` policy (HTTP-cache rules, not pinned) — biggest files, rarely revisited
 */
import type { BreedImage } from '../domain/types';

export type ImageVariant = 'thumb' | 'medium' | 'large';

export function variantUrl(image: BreedImage, variant: ImageVariant): string {
  return image[variant];
}

export function shouldAutoLoadLarge(network: { isOnline: boolean | null; isExpensive: boolean }): boolean {
  return network.isOnline !== false && !network.isExpensive;
}

/** 32-bit FNV-1a → stable, filesystem-safe cache file names. */
/* eslint-disable no-bitwise -- FNV-1a is defined in terms of 32-bit XOR/multiply */
export function hashUrl(url: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < url.length; i += 1) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
/* eslint-enable no-bitwise */

export function fileExtension(url: string): string {
  const match = /\.(jpe?g|png|webp|gif)(?:$|[?#])/i.exec(url);
  return match?.[1] !== undefined ? match[1].toLowerCase() : 'jpg';
}

export interface LruEntry {
  url: string;
  bytes: number;
  lastAccess: number;
}

/**
 * Pure LRU eviction planner: oldest first until total ≤ 90% of budget (hysteresis avoids
 * evicting on every single download once the cache is full).
 */
export function planEviction(entries: readonly LruEntry[], maxBytes: number): string[] {
  let total = entries.reduce((n, e) => n + e.bytes, 0);
  if (total <= maxBytes) return [];
  const target = maxBytes * 0.9;
  const evict: string[] = [];
  for (const e of [...entries].sort((a, b) => a.lastAccess - b.lastAccess)) {
    if (total <= target) break;
    evict.push(e.url);
    total -= e.bytes;
  }
  return evict;
}
