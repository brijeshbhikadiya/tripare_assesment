import { getDatabase, queryRows } from './database';
import type { ParsedBreed } from '../api/dogApi';
import { normalizeBreed } from '../api/normalize';
import { shortGroupName } from '../domain/filtering';
import type { Breed, BreedGroup } from '../domain/types';
import { asNumber, asString, asStringArray, isRecord, safeJsonParse } from '../utils/guards';

export interface LoadedBreeds {
  breeds: Breed[];
  /** rows that failed to parse/normalise — logged, never shown */
  corruptRows: number;
}

export async function loadBreeds(): Promise<LoadedBreeds> {
  const rows = await queryRows('SELECT id, group_id, raw_json FROM breeds ORDER BY name');
  const breeds: Breed[] = [];
  let corruptRows = 0;

  for (const row of rows) {
    if (!isRecord(row)) {
      corruptRows += 1;
      continue;
    }
    const breed = normalizeBreed(safeJsonParse(asString(row.raw_json)));
    if (breed === null) {
      corruptRows += 1;
      continue;
    }
    const storedGroup = asString(row.group_id);
    breeds.push(breed.groupId === null && storedGroup !== null ? { ...breed, groupId: storedGroup } : breed);
  }
  return { breeds, corruptRows };
}

const UPSERT_SQL = `INSERT INTO breeds (id, name, group_id, raw_json, updated_at, detail_refreshed_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    group_id = COALESCE(excluded.group_id, breeds.group_id),
    raw_json = excluded.raw_json,
    updated_at = excluded.updated_at,
    detail_refreshed_at = COALESCE(excluded.detail_refreshed_at, breeds.detail_refreshed_at)`;

/**
 * Upsert a page in ONE native call: executeBatch runs every row inside a single transaction
 * on the native side (no per-row JS↔native round-trip).
 */
export async function upsertBreeds(items: readonly ParsedBreed[], options: { detail?: boolean } = {}): Promise<void> {
  if (items.length === 0) {
    return;
  }
  const db = await getDatabase();
  const now = Date.now();
  const detailAt = options.detail === true ? now : null;
  const params = items.map(({ breed, raw }) => [breed.id, breed.name, breed.groupId, JSON.stringify(raw), now, detailAt]);
  await db.executeBatch([[UPSERT_SQL, params]]);
}

/** After a COMPLETE sync only: remove breeds the API no longer returns. Returns the removed ids. */
export async function deleteBreedsNotIn(keepIds: ReadonlySet<string>): Promise<string[]> {
  const rows = await queryRows('SELECT id FROM breeds');
  const stale = rows
    .map(r => (isRecord(r) ? asString(r.id) : null))
    .filter((id): id is string => id !== null && !keepIds.has(id));
  if (stale.length === 0) {
    return [];
  }
  const db = await getDatabase();
  await db.executeBatch([['DELETE FROM breeds WHERE id = ?', stale.map(id => [id])]]);
  return stale;
}

export async function countBreeds(): Promise<number> {
  const rows = await queryRows('SELECT COUNT(*) AS n FROM breeds');
  const row = rows[0];
  return isRecord(row) ? asNumber(row.n) ?? 0 : 0;
}

export async function replaceGroups(groups: readonly BreedGroup[]): Promise<void> {
  if (groups.length === 0) {
    return; // never wipe good cached groups with an empty response
  }
  const db = await getDatabase();
  const now = Date.now();
  await db.executeBatch([
    ['DELETE FROM breed_groups'],
    [
      'INSERT INTO breed_groups (id, name, breed_ids_json, updated_at) VALUES (?, ?, ?, ?)',
      groups.map(g => [g.id, g.name, JSON.stringify(g.breedIds), now]),
    ],
  ]);
}

export async function loadGroups(): Promise<BreedGroup[]> {
  const rows = await queryRows('SELECT id, name, breed_ids_json FROM breed_groups');
  const groups: BreedGroup[] = [];
  for (const row of rows) {
    if (!isRecord(row)) {
      continue;
    }
    const id = asString(row.id);
    const name = asString(row.name);
    if (id === null || name === null) {
      continue;
    }
    // shortGroupName also cleans names cached by older builds ("Herding Group" → "Herding").
    groups.push({ id, name: shortGroupName(name), breedIds: asStringArray(safeJsonParse(asString(row.breed_ids_json))) });
  }
  return groups;
}
