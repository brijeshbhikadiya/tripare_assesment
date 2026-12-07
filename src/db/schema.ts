/**
 * SQLite schema, versioned with PRAGMA user_version.
 *
 * Design notes (see docs/ARCHITECTURE.md → "Schema"):
 *  - `breeds.raw_json` stores the untouched API resource. Normalisation runs on read, so improving
 *    the parser (new field aliases, better coat mapping...) needs no data migration.
 *  - Only columns we query/sort by are real columns. All 283 rows are loaded into memory once
 *    at launch and filtered in JS (sub-millisecond), so per-filter indexes would be dead weight.
 *  - `image_cache` is the LRU index for the size-bounded thumbnail cache.
 */
export interface Migration {
  version: number;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS breeds (
        id                  TEXT PRIMARY KEY NOT NULL,
        name                TEXT NOT NULL,
        group_id            TEXT,
        raw_json            TEXT NOT NULL,
        updated_at          INTEGER NOT NULL,
        detail_refreshed_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_breeds_name ON breeds(name);

      CREATE TABLE IF NOT EXISTS breed_groups (
        id             TEXT PRIMARY KEY NOT NULL,
        name           TEXT NOT NULL,
        breed_ids_json TEXT NOT NULL DEFAULT '[]',
        updated_at     INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_meta (
        key   TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS image_cache (
        url         TEXT PRIMARY KEY NOT NULL,
        local_uri   TEXT NOT NULL,
        bytes       INTEGER NOT NULL,
        last_access INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_image_cache_lru ON image_cache(last_access);
    `,
  },
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;
