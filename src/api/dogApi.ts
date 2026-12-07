/**
 * Dog API v2 endpoints + the "fetch every page and merge into one 283-breed dataset" logic.
 *
 * Strategy:
 *  1. Fetch page 1 → learn `last` page and total `records` from meta.pagination (or links.last, or
 *     records ÷ page size). Never hard-coded: the brief says 6×48, the live API currently serves 10×30.
 *  2. Fetch pages 2..last with bounded concurrency; each successful page is handed to `onPage`
 *     immediately (progressive persistence → the list fills in while syncing on first launch).
 *  3. A failed page does NOT fail the sync: it is reported in `failedPages` so the caller can keep
 *     cached rows for it and show a partial-failure banner.
 *  4. Merge with a Map keyed by id → duplicates across pages are collapsed.
 */
import { normalizeBreed, normalizeGroup } from './normalize';
import type { HttpClient } from './http';
import type { Breed, BreedGroup } from '../domain/types';
import { mapWithConcurrency } from '../utils/concurrency';
import { asNumber, asString, errorMessage, getPath } from '../utils/guards';

export interface ParsedBreed {
  breed: Breed;
  /** Raw JSON:API resource — persisted as-is so normalisation can evolve without a migration. */
  raw: unknown;
}

export interface BreedPage {
  page: number;
  items: ParsedBreed[];
  lastPage: number;
  totalRecords: number | null;
  droppedRecords: number;
}

export interface FailedPage {
  page: number;
  message: string;
}

export interface FetchAllBreedsResult {
  items: ParsedBreed[];
  totalPages: number;
  expectedRecords: number | null;
  succeededPages: number[];
  failedPages: FailedPage[];
  droppedRecords: number;
}

export interface FetchAllBreedsOptions {
  concurrency: number;
  signal?: AbortSignal;
  onPage?: (page: BreedPage) => Promise<void> | void;
}

export interface DogApi {
  fetchBreedPage(page: number, signal?: AbortSignal): Promise<BreedPage>;
  fetchAllBreeds(options: FetchAllBreedsOptions): Promise<FetchAllBreedsResult>;
  fetchBreed(id: string, signal?: AbortSignal): Promise<ParsedBreed>;
  fetchGroups(signal?: AbortSignal): Promise<BreedGroup[]>;
}

/** Hard cap so a broken `last` value can never make us loop forever. */
const MAX_PAGES = 50;

export function pageFromUrl(url: unknown): number | null {
  const str = asString(url);
  if (str === null) return null;
  const match = /page(?:\[|%5B)number(?:\]|%5D)=(\d+)/i.exec(str);
  return match?.[1] !== undefined ? Number(match[1]) : null;
}

export function createDogApi(client: HttpClient, baseUrl: string): DogApi {
  const breedsUrl = (page: number): string => `${baseUrl}/breeds?page[number]=${page}`;

  const fetchBreedPage = async (page: number, signal?: AbortSignal): Promise<BreedPage> => {
    const body = await client.getJson(breedsUrl(page), signal);
    const data = getPath(body, ['data']);
    if (!Array.isArray(data)) throw new Error(`Malformed breeds page ${page}: "data" is not an array`);

    const items: ParsedBreed[] = [];
    for (const raw of data) {
      const breed = normalizeBreed(raw);
      if (breed !== null) items.push({ breed, raw });
    }

    // Page count, most to least explicit. The live API (observed: 283 records at ~30/page = 10 pages,
    // not the 6×48 in the brief) omits `last` on some pages, so fall back to records ÷ page size.
    const totalRecords = asNumber(getPath(body, ['meta', 'pagination', 'records']));
    const derived = page === 1 && totalRecords !== null && data.length > 0 ? Math.ceil(totalRecords / data.length) : null;
    const lastPage =
      asNumber(getPath(body, ['meta', 'pagination', 'last'])) ??
      pageFromUrl(getPath(body, ['links', 'last'])) ??
      derived ??
      page;

    return {
      page,
      items,
      lastPage: Math.min(Math.max(1, Math.trunc(lastPage)), MAX_PAGES),
      totalRecords,
      droppedRecords: data.length - items.length,
    };
  };

  return {
    fetchBreedPage,

    async fetchAllBreeds({ concurrency, signal, onPage }) {
      // Page 1 is mandatory: without it we don't know how many pages exist. Its failure fails the sync.
      const first = await fetchBreedPage(1, signal);
      await onPage?.(first);

      const remaining = Array.from({ length: first.lastPage - 1 }, (_, i) => i + 2);
      const outcomes = await mapWithConcurrency(remaining, concurrency, async (page) => {
        try {
          const result = await fetchBreedPage(page, signal);
          await onPage?.(result);
          return { ok: true as const, result };
        } catch (error: unknown) {
          if (signal?.aborted) throw error;
          return { ok: false as const, failure: { page, message: errorMessage(error) } };
        }
      });

      const pages = [first, ...outcomes.flatMap((o) => (o.ok ? [o.result] : []))];
      const merged = new Map<string, ParsedBreed>();
      for (const p of pages) for (const item of p.items) merged.set(item.breed.id, item);

      return {
        items: [...merged.values()].sort((a, b) => a.breed.name.localeCompare(b.breed.name)),
        totalPages: first.lastPage,
        expectedRecords: first.totalRecords,
        succeededPages: pages.map((p) => p.page).sort((a, b) => a - b),
        failedPages: outcomes.flatMap((o) => (o.ok ? [] : [o.failure])),
        droppedRecords: pages.reduce((n, p) => n + p.droppedRecords, 0),
      };
    },

    async fetchBreed(id, signal) {
      const body = await client.getJson(`${baseUrl}/breeds/${encodeURIComponent(id)}`, signal);
      const raw = getPath(body, ['data']);
      const breed = normalizeBreed(raw);
      if (breed === null) throw new Error(`Malformed breed payload for ${id}`);
      return { breed, raw };
    },

    async fetchGroups(signal) {
      const groups = new Map<string, BreedGroup>();
      let url: string | null = `${baseUrl}/groups`;
      for (let i = 0; url !== null && i < 10; i += 1) {
        const body = await client.getJson(url, signal);
        const data = getPath(body, ['data']);
        if (Array.isArray(data)) {
          for (const raw of data) {
            const group = normalizeGroup(raw);
            if (group !== null) groups.set(group.id, group);
          }
        }
        const next = asString(getPath(body, ['links', 'next']));
        url = next !== null && next !== url ? next : null;
      }
      return [...groups.values()];
    },
  };
}
