# Architecture

## 1. Goals that shaped the design

| Constraint | Design response |
|---|---|
| Must work fully offline after the first fetch | SQLite holds everything; the UI only ever reads the in-memory store hydrated from SQLite |
| Unreliable network | Per-request timeout + exponential backoff with jitter; per-page failure isolation; single-flight sync |
| Messy source data | Every API field goes through `unknown` → type guards → domain model; bad records are dropped and counted, never crash |
| 283 *rich* rows at 60 fps | Rows render a slim, pre-computed `BreedSummary`; the rich `Breed` is only read on the detail screen |
| <3 s to interactive (cached) | Cold start = one SQLite read + normalisation (~tens of ms), *before* any network call |
| <150 MB memory | Thumbnails in the list, medium in detail, large only on demand; bounded caches (SDWebImage memory tier capped at 32 MB, LRU disk thumbnail cache); memory-warning purge. Measured: 144 MB peak while scrolling all 283 rows |

## 2. Layers

```mermaid
flowchart TB
  subgraph UI["UI (React Native)"]
    LS[BreedListScreen<br/>FlashList + sticky group headers]
    DS[BreedDetailScreen<br/>Overview · Traits · Gallery]
    FB[FilterSheet / SearchBar]
    SB[SyncBanner]
  end

  subgraph State["State (Zustand)"]
    BS[(breedStore<br/>breedsById · summariesById · allIds<br/>groupsById · sync · network)]
    FS[(filterStore<br/>query · filters)]
  end

  subgraph Domain["Domain (pure TS)"]
    FL[filtering.ts<br/>search · filter · sections]
    SZ[size.ts<br/>size bands · coat buckets]
  end

  subgraph Data["Data"]
    SE[syncEngine<br/>single-flight orchestrator]
    LC[useSyncLifecycle<br/>NetInfo · AppState]
    RQ[TanStack Query<br/>detail refresh]
    API[dogApi<br/>6-page fetch & merge]
    HTTP[http client<br/>timeout · retry · backoff]
    NZ[normalize.ts<br/>unknown → domain]
    DB[(SQLite<br/>breeds · breed_groups<br/>sync_meta · image_cache)]
    TC[thumbnailCache<br/>LRU, size-bounded]
  end

  LS --> BS & FS & FL
  DS --> BS & RQ
  FB --> FS
  SB --> BS
  LC --> SE
  SE --> API --> HTTP
  API --> NZ
  SE --> DB
  SE --> BS
  RQ --> API
  RQ --> DB
  LS -. thumbs .-> TC --> DB
```

## 3. Data flow: API → Cache → UI

```mermaid
sequenceDiagram
  autonumber
  participant App
  participant DB as SQLite
  participant Store as Zustand store
  participant Sync as syncEngine
  participant API as Dog API v2

  App->>DB: bootstrap(): load breeds, groups, sync_meta
  DB-->>Store: hydrate() — UI interactive here (offline OK)
  App->>Sync: useSyncLifecycle → maybeSync('launch')
  alt stale or last sync not OK, and online
    Sync->>API: GET /groups
    API-->>Sync: 9 groups → DB → Store
    Sync->>API: GET /breeds?page[number]=1
    API-->>Sync: first page + page count (live API: ~30/page → 10 pages)
    Sync->>DB: upsert page 1 (transaction)
    Sync->>Store: upsertBreeds(page 1) — first launch only (warm cache: merged once at end)
    par pages 2..N, concurrency 3
      Sync->>API: GET /breeds?page[number]=n
      API-->>Sync: page n (or error after retries)
      Sync->>DB: upsert page n
      Sync->>Store: upsertBreeds(page n) — first launch only
    end
    alt all pages OK
      Sync->>DB: delete breeds no longer returned; lastSyncedAt = now
    else some pages failed
      Sync->>DB: keep cached rows; lastResult = partial, failedPages = [..]
    end
    Sync->>Store: patchSync() → banner updates
    Sync-->>App: requestIdleCallback → prefetch list thumbnails (unmetered only)
  end
  Note over App,API: NetInfo offline→online and AppState→active re-run maybeSync()
```

## 4. Offline-first strategy

1. **Read path never touches the network.** Screens read Zustand; Zustand is hydrated from SQLite at launch.
2. **Write path is API → SQLite → Store.** Each page is committed to SQLite *before* it reaches the store, so what the user sees is always durable. On first launch (empty cache) pages are shown as they land; with a warm cache they are merged once at the end, so a background sync never causes repeated list re-renders mid-scroll.
3. **Triggers** (`useSyncLifecycle`): launch, offline→online transition, app foreground, pull-to-refresh, banner "Retry". Automatic triggers only fire when data is stale (`SYNC_STALE_MINUTES` in `.env`, default 6 h) or the last attempt was not fully successful.
4. **Single-flight:** concurrent triggers share one in-flight promise.
5. **Partial failure:** page 1 failing fails the run (we can't know the page count); any other page failing is isolated — the rows from that page stay as cached, `failedPages` is persisted, and the banner says *"Some breeds couldn't update (page 4). Showing cached data · Last synced 2 hours ago"* with a Retry action. `lastSyncedAt` is only advanced on a fully successful sync, so the freshness label never over-claims.
6. **Deletes:** breeds removed upstream are pruned only after a *complete* sync, and only if the response isn't suspiciously small (`isSafeToPrune`: never drop below 50% of the cache).
7. **Detail enrichment:** opening a breed shows the cached record instantly and refreshes `GET /breeds/:id` in the background via TanStack Query (dedup, `staleTime` 10 min, refetch on reconnect/focus). The fresh copy is persisted.

## 5. Schema

```sql
breeds        (id PK, name, group_id, raw_json, updated_at, detail_refreshed_at)   -- idx on name
breed_groups  (id PK, name, breed_ids_json, updated_at)
sync_meta     (key PK, value JSON)   -- 'sync' → {lastSyncedAt, lastAttemptAt, lastResult, lastError, failedPages}
image_cache   (url PK, local_uri, bytes, last_access)                               -- idx on last_access (LRU)
```

* **`raw_json` stores the untouched API resource**; normalisation happens on read. Improving the parser (new field alias, better coat mapping) needs no migration and fixes already-cached rows.
* **Filters are not SQL columns.** All 283 rows are loaded once; filtering 283 pre-computed summaries in JS is sub-millisecond, avoids async round-trips per keystroke, and keeps the filter logic pure and unit-tested. If the dataset grew 100×, the move would be to add indexed columns (`size_band`, `coat_length`, `hypoallergenic`, trait scores) and push `WHERE` clauses down.
* Driver: **op-sqlite** (JSI, synchronous native calls, no bridge serialization). Each page is written with one `executeBatch` call, which runs every row in a single native transaction.
* Migrations are versioned with `PRAGMA user_version` and run inside a transaction. WAL mode is on.

## 6. Image strategy

| Where | Variant | Cache | Offline |
|---|---|---|---|
| List row (56 px) | `thumb` of the first image | Own LRU on disk (`<CacheDir>/breed-thumbs` via react-native-blob-util), indexed in SQLite, budget `IMAGE_CACHE_MAX_MB` (default 60 MB), evicts oldest to 90% | ✅ prefetched after each successful sync on unmetered networks |
| Detail hero, gallery pages | `medium`, with `thumb` as instant placeholder (`ProgressiveImage`) | FastImage `immutable` (memory + disk) | ✅ if viewed before; else the thumb placeholder |
| Fullscreen | `large` (medium shown first as placeholder) | FastImage `web` (standard HTTP-cache rules, not pinned) | Auto-loaded on Wi-Fi; tap "Load full resolution" on cellular |

Upgrade path: **thumb → medium** when the detail screen opens; **medium → large** only when the user goes fullscreen. `ProgressiveImage` keeps the lower variant underneath until the higher one has loaded, then unmounts it to free the bitmap. On `memoryWarning`, `FastImage.clearMemoryCache()` drops decoded images.

## 7. Error handling

* `ErrorBoundary` wraps: the whole app, the list screen, the detail screen, and *each* detail tab individually.
* Network errors never throw into React; they become `sync.lastResult/lastError` and drive the banner.
* Corrupt DB rows are skipped and counted; a DB that can't open degrades to network-only mode.

## 8. Folder structure

```
src/
  App.tsx                 providers, bootstrap, sync lifecycle
  api/                    http client, dogApi (6-page merge), normalize, TanStack Query client
  config/env.ts           typed .env access (react-native-dotenv, types in types/env.d.ts)
  db/                     SQLite open/migrate, repositories
  domain/                 types, constants, size bands, filtering (pure)
  images/                 variant policy, LRU thumbnail cache
  store/                  Zustand breed + filter stores
  sync/                   bootstrap, sync engine, lifecycle hook, pure sync policy
  hooks/                  useBreedDetail, useDebouncedValue, useNow, useScrollBenchmark
  perf/                   startup clock (time-to-interactive), benchmark verdict
  navigation/             typed stack + param lists
  screens/                list, detail (+ detail/ tabs)
  components/             rows, banner, chips, filter sheet, trait scale, error boundary, ProgressiveImage
  theme/                  light/dark palettes
  utils/                  guards (unknown → typed), format, concurrency
  types/                  module declarations (@env)
  __tests__/              unit tests
android/, ios/            native projects (React Native CLI)
scripts/                  ensure-pods.js (auto pod install), bundle-breakdown.js
```
