/**
 * Size-bounded, persistent thumbnail cache (LRU), so the list renders images fully offline.
 *
 * - Files live in <CacheDir>/breed-thumbs (the OS may purge them; we self-heal on load error).
 * - Index (url → file, bytes, lastAccess) lives in SQLite so eviction survives restarts.
 * - `resolve()` is a synchronous Map lookup → safe to call during list-row render.
 * - Access times are batched in memory and flushed when the app backgrounds.
 */
import ReactNativeBlobUtil from 'react-native-blob-util';

import { fileExtension, hashUrl, planEviction } from './imagePolicy';
import { env } from '../config/env';
import { getDatabase, queryRows } from '../db/database';
import { mapWithConcurrency } from '../utils/concurrency';
import { asNumber, asString, isRecord } from '../utils/guards';

interface Entry {
  /** absolute filesystem path (no scheme) */
  path: string;
  bytes: number;
  lastAccess: number;
}

const { fs } = ReactNativeBlobUtil;
const toFileUri = (path: string): string => (path.startsWith('file://') ? path : `file://${path}`);

class ThumbnailCache {
  private readonly entries = new Map<string, Entry>();
  private readonly inFlight = new Map<string, Promise<string | null>>();
  private readonly dirty = new Set<string>();
  /** downloaded but not yet written to the SQLite index — flushed in batches */
  private pendingIndex: [string, string, number, number][] = [];
  private readonly dir = `${fs.dirs.CacheDir}/breed-thumbs`;
  private initialized = false;

  constructor(private readonly maxBytes: number) {}

  get totalBytes(): number {
    let n = 0;
    for (const e of this.entries.values()) {
      n += e.bytes;
    }
    return n;
  }

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    if (!(await fs.isDir(this.dir))) {
      await fs.mkdir(this.dir);
    }
    const rows = await queryRows('SELECT url, local_uri, bytes, last_access FROM image_cache');
    for (const row of rows) {
      if (!isRecord(row)) {
        continue;
      }
      const url = asString(row.url);
      const path = asString(row.local_uri);
      if (url === null || path === null) {
        continue;
      }
      this.entries.set(url, { path, bytes: asNumber(row.bytes) ?? 0, lastAccess: asNumber(row.last_access) ?? 0 });
    }
    this.initialized = true;
  }

  /** Synchronous: local `file://` URI if cached, else null (caller falls back to the remote URL). */
  resolve(url: string): string | null {
    const entry = this.entries.get(url);
    if (entry === undefined) {
      return null;
    }
    entry.lastAccess = Date.now();
    this.dirty.add(url);
    return toFileUri(entry.path);
  }

  /** Download (deduplicated) and index a single thumbnail; returns its local URI or null. */
  async ensure(url: string): Promise<string | null> {
    const uri = await this.fetchOne(url);
    await this.flushIndex();
    return uri;
  }

  /**
   * Bulk warm-up after a sync. PERF: files download in parallel on native threads; the JS side only
   * writes the SQLite index and runs eviction once per chunk (not once per file), keeping JS-thread
   * work tiny while the user may be scrolling.
   */
  async prefetch(urls: readonly string[], concurrency = 4, chunkSize = 24): Promise<void> {
    if (!this.initialized) {
      return;
    }
    const missing = [...new Set(urls)].filter(u => !this.entries.has(u));
    for (let i = 0; i < missing.length; i += chunkSize) {
      await mapWithConcurrency(missing.slice(i, i + chunkSize), concurrency, u => this.fetchOne(u));
      await this.flushIndex();
    }
  }

  private fetchOne(url: string): Promise<string | null> {
    const cached = this.entries.get(url);
    if (cached !== undefined) {
      return Promise.resolve(toFileUri(cached.path));
    }
    const pending = this.inFlight.get(url);
    if (pending !== undefined) {
      return pending;
    }
    const task = this.download(url).finally(() => this.inFlight.delete(url));
    this.inFlight.set(url, task);
    return task;
  }

  /** Called when a cached file failed to render (e.g. purged by the OS). */
  async invalidate(url: string): Promise<void> {
    const entry = this.entries.get(url);
    if (entry === undefined) {
      return;
    }
    this.entries.delete(url);
    await this.safeDelete(entry.path);
    const db = await getDatabase();
    await db.execute('DELETE FROM image_cache WHERE url = ?', [url]);
  }

  async flushAccessTimes(): Promise<void> {
    if (this.dirty.size === 0) {
      return;
    }
    const updates: [number, string][] = [];
    for (const url of this.dirty) {
      const e = this.entries.get(url);
      if (e) {
        updates.push([e.lastAccess, url]);
      }
    }
    this.dirty.clear();
    const db = await getDatabase();
    await db.executeBatch([['UPDATE image_cache SET last_access = ? WHERE url = ?', updates]]);
  }

  private async download(url: string): Promise<string | null> {
    const path = `${this.dir}/${hashUrl(url)}.${fileExtension(url)}`;
    try {
      const res = await ReactNativeBlobUtil.config({ path }).fetch('GET', url);
      if (res.info().status !== 200) {
        await this.safeDelete(path);
        return null;
      }
      const { size } = await fs.stat(path);
      const entry: Entry = { path, bytes: size, lastAccess: Date.now() };
      this.entries.set(url, entry);
      this.pendingIndex.push([url, path, size, entry.lastAccess]);
      return toFileUri(path);
    } catch (error: unknown) {
      console.warn('[thumbnailCache] download failed', url, error);
      await this.safeDelete(path);
      return null;
    }
  }

  /** Write all pending index rows in ONE native batch, then enforce the size budget once. */
  private async flushIndex(): Promise<void> {
    if (this.pendingIndex.length === 0) {
      return;
    }
    const rows = this.pendingIndex;
    this.pendingIndex = [];
    const db = await getDatabase();
    await db.executeBatch([
      [
        `INSERT INTO image_cache (url, local_uri, bytes, last_access) VALUES (?, ?, ?, ?)
         ON CONFLICT(url) DO UPDATE SET local_uri = excluded.local_uri, bytes = excluded.bytes, last_access = excluded.last_access`,
        rows,
      ],
    ]);
    await this.evictIfNeeded();
  }

  private async evictIfNeeded(): Promise<void> {
    const plan = planEviction(
      [...this.entries].map(([url, e]) => ({ url, bytes: e.bytes, lastAccess: e.lastAccess })),
      this.maxBytes,
    );
    if (plan.length === 0) {
      return;
    }
    for (const url of plan) {
      const e = this.entries.get(url);
      this.entries.delete(url);
      if (e) {
        await this.safeDelete(e.path);
      }
    }
    const db = await getDatabase();
    await db.executeBatch([['DELETE FROM image_cache WHERE url = ?', plan.map(u => [u])]]);
  }

  private async safeDelete(path: string): Promise<void> {
    try {
      if (await fs.exists(path)) {
        await fs.unlink(path);
      }
    } catch {
      // already gone — nothing to do
    }
  }
}

export const thumbnailCache = new ThumbnailCache(env.imageCacheMaxBytes);
