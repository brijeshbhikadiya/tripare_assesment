import { breedsPage, rawBreed } from './fixtures';
import { createDogApi, pageFromUrl, type BreedPage } from '../api/dogApi';
import type { HttpClient } from '../api/http';

const BASE = 'https://dogapi.dog/api/v2';

/** 283 breeds over 6 pages: 5 × 48 + 43 — mirrors the real API. */
function pageIds(page: number): string[] {
  const size = page < 6 ? 48 : 283 - 5 * 48;
  return Array.from({ length: size }, (_, i) => `b${String((page - 1) * 48 + i).padStart(3, '0')}`);
}

function fakeClient(overrides: Record<number, unknown | Error> = {}): HttpClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async getJson(url: string) {
      calls.push(url);
      const page = pageFromUrl(url) ?? 1;
      const override = overrides[page];
      if (override instanceof Error) throw override;
      return override ?? breedsPage(page, pageIds(page));
    },
  };
}

describe('pageFromUrl', () => {
  it('reads raw and percent-encoded page params', () => {
    expect(pageFromUrl(`${BASE}/breeds?page[number]=4`)).toBe(4);
    expect(pageFromUrl(`${BASE}/breeds?page%5Bnumber%5D=6`)).toBe(6);
    expect(pageFromUrl('nope')).toBeNull();
    expect(pageFromUrl(42)).toBeNull();
  });
});

describe('fetchAllBreeds', () => {
  it('fetches all 6 pages and merges 283 unique breeds, sorted by name', async () => {
    const client = fakeClient();
    const onPage = jest.fn<void, [BreedPage]>();
    const result = await createDogApi(client, BASE).fetchAllBreeds({ concurrency: 3, onPage });

    expect(result.items).toHaveLength(283);
    expect(result.totalPages).toBe(6);
    expect(result.expectedRecords).toBe(283);
    expect(result.succeededPages).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.failedPages).toEqual([]);
    expect(onPage).toHaveBeenCalledTimes(6);
    expect(client.calls[0]).toBe(`${BASE}/breeds?page[number]=1`);
    const names = result.items.map((i) => i.breed.name);
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
  });

  it('de-duplicates breeds that appear on two pages', async () => {
    const dupPage3 = breedsPage(3, [...pageIds(3).slice(1), 'b048']); // b048 is also on page 2
    const result = await createDogApi(fakeClient({ 3: dupPage3 }), BASE).fetchAllBreeds({ concurrency: 2 });
    expect(result.items).toHaveLength(283 - 1);
  });

  it('reports a failed page without failing the whole sync', async () => {
    const result = await createDogApi(fakeClient({ 4: new Error('503') }), BASE).fetchAllBreeds({ concurrency: 3 });
    expect(result.failedPages).toEqual([{ page: 4, message: '503' }]);
    expect(result.succeededPages).toEqual([1, 2, 3, 5, 6]);
    expect(result.items).toHaveLength(283 - 48);
  });

  it('fails when page 1 fails (page count unknown)', async () => {
    await expect(createDogApi(fakeClient({ 1: new Error('offline') }), BASE).fetchAllBreeds({ concurrency: 3 })).rejects.toThrow('offline');
  });

  it('drops malformed records and counts them', async () => {
    const page1 = breedsPage(1, pageIds(1)) as { data: unknown[] };
    page1.data.push({ id: 'broken' }, 'garbage', null);
    const result = await createDogApi(fakeClient({ 1: page1 }), BASE).fetchAllBreeds({ concurrency: 3 });
    expect(result.droppedRecords).toBe(3);
    expect(result.items).toHaveLength(283);
  });

  it('falls back to links.last when meta.pagination is missing', async () => {
    const page1 = { data: [rawBreed('only', 'Only')], links: { last: `${BASE}/breeds?page[number]=1` } };
    const result = await createDogApi(fakeClient({ 1: page1 }), BASE).fetchAllBreeds({ concurrency: 3 });
    expect(result.totalPages).toBe(1);
    expect(result.items).toHaveLength(1);
  });

  it('throws on a structurally invalid page', async () => {
    await expect(createDogApi(fakeClient({ 1: { data: 'nope' } }), BASE).fetchBreedPage(1)).rejects.toThrow('Malformed');
  });
});

describe('fetchBreed / fetchGroups', () => {
  it('normalizes a single breed', async () => {
    const client: HttpClient = { getJson: async () => ({ data: rawBreed('b1', 'Beagle') }) };
    const { breed } = await createDogApi(client, BASE).fetchBreed('b1');
    expect(breed.name).toBe('Beagle');
  });

  it('follows links.next for groups', async () => {
    const pages: Record<string, unknown> = {
      [`${BASE}/groups`]: { data: [{ id: 'g1', attributes: { name: 'Toy' } }], links: { next: `${BASE}/groups?page[number]=2` } },
      [`${BASE}/groups?page[number]=2`]: { data: [{ id: 'g2', attributes: { name: 'Hound' } }], links: { next: null } },
    };
    const client: HttpClient = { getJson: async (url) => pages[url] };
    const groups = await createDogApi(client, BASE).fetchGroups();
    expect(groups.map((g) => g.name)).toEqual(['Toy', 'Hound']);
  });
});
