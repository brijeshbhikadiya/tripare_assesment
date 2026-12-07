import { open, type DB, type Scalar } from '@op-engineering/op-sqlite';

import { MIGRATIONS } from './schema';
import { asNumber } from '../utils/guards';

const DB_NAME = 'dog-breeds.db';
let dbPromise: Promise<DB> | null = null;

/** op-sqlite's execute() runs one statement; split migration scripts on `;`. */
const statements = (sql: string): string[] =>
  sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0);

async function migrate(db: DB): Promise<void> {
  const res = await db.execute('PRAGMA user_version');
  const current = asNumber(res.rows[0]?.user_version) ?? 0;
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) {
      continue;
    }
    await db.transaction(async tx => {
      for (const stmt of statements(migration.sql)) {
        await tx.execute(stmt);
      }
    });
    // PRAGMA user_version can't take bound params; version is a trusted constant.
    await db.execute(`PRAGMA user_version = ${migration.version}`);
  }
}

async function openDb(): Promise<DB> {
  const db = open({ name: DB_NAME });
  await db.execute('PRAGMA journal_mode = WAL');
  await migrate(db);
  return db;
}

/** Lazily-opened singleton. A failed open is not cached, so the next call retries. */
export function getDatabase(): Promise<DB> {
  if (dbPromise === null) {
    dbPromise = openDb().catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

/** Rows come back as Record<string, Scalar>; widen to unknown so callers must use guards. */
export async function queryRows(sql: string, params: Scalar[] = []): Promise<unknown[]> {
  const db = await getDatabase();
  const res = await db.execute(sql, params);
  return res.rows;
}
