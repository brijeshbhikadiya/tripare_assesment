# Technical decisions & rationale

## 1. Payload richness vs row cost (the key performance trade-off)

283 rows is not a big list: any virtualized list handles that row count. The difficulty is that **each record is heavy**. A breed carries nested `traits` (11 scores), `coat`, `origin`, ranges for weight, height and life, name lists, and up to **9 images × 3 variants with attribution**. If a list row receives that object and derives its labels while rendering, each frame does needless work: string formatting, nested lookups, image-variant selection and re-renders whenever any nested field changes identity.

**Decision:** split the model in two.

| | `Breed` (rich) | `BreedSummary` (slim) |
|---|---|---|
| Used by | Detail screen only | List rows only |
| Shape | Everything, nested | 12 flat primitives |
| Computed | On normalisation | Once per breed, when it enters the store |
| Contains | All images, traits, origin… | `thumbUrl`, `metaLine` (pre-formatted), `searchText`, filter fields |

Consequences:

* `BreedRow` is a `memo` component with flat props, fixed height (80 pt) and one image. It reads no nested data and allocates no strings while rendering.
* Search and filtering run over flat summaries, which is sub-millisecond for 283 items. They never look inside the image arrays.
* The store keeps **object identity for unchanged summaries** after a sync, so memoized rows don't re-render when a background refresh lands.
* **Cost:** about 283 extra small objects in memory (a few tens of KB), plus a little derived-data bookkeeping in `upsertBreeds`. That is worth it for jank-free scrolling.

Supporting choices: FlashList v2 (cell recycling, `getItemType` keeps header and row pools separate, sticky headers inside one list), recycled cells reuse the same native image view (only `source` changes, no `key` remount), a 56 px thumbnail rather than a medium image in rows, and `drawDistance` tuned to about 7 rows.

## 2. State management: Zustand

* The cache is **app-global, normalized** (`byId` + `allIds`), and written from outside React by the sync engine. Zustand's `getState()` and `setState()` work outside components without providers or thunks.
* Selector-based subscriptions (`useShallow`) mean the banner re-renders on sync changes without the list re-rendering, and vice versa.
* It is much smaller than Redux Toolkit (≈1 KB). There is no action or reducer boilerplate for an app with two stores.
* *Rejected:* **Redux Toolkit** works well, but its devtools and boilerplate don't pay off here. **Context + reducer** would re-render every consumer on any change, which is a real cost with 283 rows. **Jotai** fits fine-grained atoms well, but the cache is naturally one normalized object.

## 3. Persistence: SQLite (`@op-engineering/op-sqlite`)

* It is **transactional**: a page of breeds commits atomically via one `executeBatch` call, and a crash mid-sync can't leave half a page.
* It handles **structured data with an LRU index** for images in the same database.
* Raw JSON is stored per row, and normalisation happens on read. That makes **parser fixes retroactive** with no migration.
* **Why op-sqlite specifically:** it uses JSI, so calls don't go through the old bridge with JSON serialization. It is the fastest maintained SQLite binding for bare React Native, supports the New Architecture, and has a small API (`execute`, `executeBatch`, `transaction`).
* *Rejected:* **AsyncStorage** would mean one big JSON blob, rewriting about 1 MB on every page, with no transactions and no partial updates. **WatermelonDB** is a heavy dependency (schema DSL, sync protocol, decorators) for a read-mostly catalogue of 283 rows. **react-native-sqlite-storage** is bridge-based, slower and less actively maintained.

## 4. API layer: custom HTTP client plus TanStack Query

* **Bulk sync** (all pages, merge, partial-failure semantics, progressive persistence) is domain logic. It lives in `dogApi.fetchAllBreeds` and `syncEngine`, not in a generic query cache.
* **Retries:** these use exponential backoff with *equal jitter* (`delay ∈ [exp/2, exp]`, base 500 ms, cap 8 s, 3 retries). Retried: network errors, timeouts, 408, 429 (honouring `Retry-After`) and 5xx. Not retried: other 4xx errors and user cancellation. A 10 s timeout applies per attempt via `AbortController`.
* **TanStack Query** is used where a query cache helps: per-breed detail refresh, with dedup, `staleTime`, and refetch on reconnect and focus via `onlineManager` and `focusManager` wired to NetInfo and AppState. Query-level `retry` is off because the HTTP client already retries, so attempts don't multiply.
* **Pagination:** page 1 first, to learn `meta.pagination.last` (falling back to `links.last`). Pages 2–6 then run with concurrency 3, which is polite to a free API and about 2× faster than sequential. Each page is committed as it arrives, so on first launch the list fills page by page. Results are merged with a `Map` keyed by id, which removes duplicates across pages.

## 5. Offline sync strategy

* *Stale-while-revalidate at dataset level:* always show the cache, and sync in the background when stale (6 h default) or when the last sync failed or was partial.
* Sync triggers are launch, reconnect (NetInfo offline→online), foreground (AppState), pull-to-refresh and the banner Retry.
* `lastSyncedAt` advances **only on full success**. That keeps the freshness label honest.
* Breeds removed upstream are pruned only after a full sync, and only if the response isn't suspiciously small.
* *Not done:* OS-scheduled background fetch (`react-native-background-fetch`). Dog-breed data changes rarely, so reconnect and foreground triggers are enough. It is listed as a follow-up.

## 6. Navigation: React Navigation 7 (native stack plus material top tabs)

* Typed param lists (`RootStackParamList`, `DetailTabParamList`) and a global `ReactNavigation.RootParamList` augmentation make `navigate('BreedDetail', {breedId, name})` type-checked.
* Detail tabs use `lazy: true`, so the Gallery's images don't load until the user visits that tab.
* It is the standard navigation library for React Native CLI apps. `react-native-screens` gives real native stack transitions, and `react-native-pager-view` gives native swipe between tabs.

## 7. Why React Native CLI (bare) instead of Expo

* **Full native control** of `ios/` and `android/`: Podfile, Gradle, `Info.plist`, and the `MainActivity` change `react-native-screens` needs. Nothing is generated, so what reviewers read is what ships.
* **Library choice is unrestricted:** op-sqlite (JSI), FastImage (SDWebImage / Glide) and react-native-blob-util are the de-facto standards in bare apps.
* **Trade-off:** the first run compiles native code. Quick Start therefore includes `pod install`, and the first iOS build takes a few minutes. Later runs are just Metro.

## 8. Images: FastImage + react-native-blob-util

* **FastImage** (`@d11/react-native-fast-image`, the maintained fork) wraps SDWebImage on iOS and Glide on Android. That gives aggressive memory and disk caching, request priorities and a native fade. The `immutable` policy is used for thumbnails and medium images (their URLs never change content), and `web` (normal HTTP-cache rules) for the rarely revisited large images.
* **Bounded decode cache (iOS).** SDWebImage's in-memory cache is unbounded by default. Profiling showed a full-list scroll pinning ~270 decoded thumbnails (41 MB), so `AppDelegate.swift` caps it at 32 MB. The Podfile declares `SDWebImage` (already a FastImage dependency, same locked version) with modular headers so Swift can import it. Peak memory went from 153 to 144 MB with no FPS change. See PERFORMANCE.md §3.
* FastImage has no `placeholder` prop, so `ProgressiveImage` layers the lower variant under the requested one and unmounts it once the target has loaded.
* For list recycling, the thumbnail has **no `key`**. When FlashList reuses a cell for another breed, only `source` changes on the same native view. SDWebImage and Glide cancel the old request and clear the old bitmap, and the 56 px thumb is usually already in memory. Remounting with `key={url}` would destroy and recreate a native view for every recycled cell during a fling, which is a measurable frame-drop risk on Android.
* **Why our own thumbnail store on top of FastImage's disk cache?** FastImage's cache is opaque. It has no size budget we can set, no LRU we can inspect, and the OS can purge it. Writing list thumbnails with react-native-blob-util to `<CacheDir>/breed-thumbs`, indexed in SQLite, gives a **guaranteed, bounded, offline-first** list. That is the "image caching with size limits" requirement.
* *Type note:* FastImage 8.x declares its style through React Native's `FlexStyle` type, which RN 0.88 no longer exports. `ProgressiveImage` keeps the code fully typed, with no casts and no `any` (see the comment in the file).

## 9. Environment variables: react-native-dotenv

`.env` values are inlined at build time by a Babel plugin and imported from `@env`, with types in `src/types/env.d.ts`. Every value is optional (`allowUndefined`), so CI and fresh clones work without a `.env`, and `env.ts` validates each value and falls back to a default. *Rejected:* `react-native-config` adds native build steps for values that only JS reads.

## 10. Derived "size band"

The API gives weight ranges, not sizes. The band is derived from the **mean of the male and female weight-range midpoints** (kg): small < 10, medium < 25, large < 45, giant ≥ 45. When weight is missing it falls back to height (cm: 38, 56, 66). With neither it returns `unknown`, which is shown honestly rather than guessed. Thresholds live in `domain/constants.ts` and are unit-tested at the boundaries.

## 11. Filter semantics

* **Within a category: OR.** Size *small* or *medium*; group *Toy* or *Terrier*.
* **Across categories: AND.** Toy **and** small **and** hypoallergenic.
* **Temperament tags: AND**, because tags describe one dog: *Friendly* + *Intelligent* means a breed that is both. The sheet offers the **24 most common tags**, with counts. The source has well over a hundred distinct tags, and showing them all would bury the useful ones; selected tags always stay visible.
* **Trait thresholds are inclusive** (≥ 4), and breeds with no score are excluded.

## 12. Messy data policy

* Everything enters as `unknown`. Guards coerce `"12"` → 12, reorder reversed ranges, split comma-joined name lists, deduplicate case-insensitively, accept several key aliases (`other_names`/`aliases`, `thumb`/`thumbnail`, `urls.medium`, …) and clamp trait scores to 0–5.
* `exercise_minutes` is **minutes per day, not a 1–5 score**. It is clamped to 0–600 and drawn as a continuous bar against a 120-minute reference.
* Records without an id or name are dropped and counted (`droppedRecords`) and logged. A broken record never crashes the list.
* Unknown trait scores **fail** a trait-threshold filter. We don't claim a breed is "good with children ≥ 4" without data.
* Coat lengths are bucketed from free text (`wire`/`wiry`/`rough`/`broken` → wire; `hairless` → short).

### What the live API actually returns (verified while running the app)

| Brief / docs say | Live API returns | How the app handles it |
|---|---|---|
| 283 breeds, 48/page, 6 pages | 283 records at **~30/page, 10 pages**; some pages have no `last` | Page count derived from `meta.pagination.last` → `links.last` → `records ÷ page size`, never hard-coded |
| Groups "Herding, Hound, …" | `"Herding Group"`, `"Miscellaneous Class"`, …, sorted alphabetically | Suffix stripped in normalisation; sections and chips follow the brief's order |
| Coat length short/medium/long/**wire** | Wire is `coat.type: "wire"`; `coat.length` is short/medium/long/**hairless** | Wire coat type wins → *Wire*; hairless → *Short* |
| Image attribution | `attribution.{author, license, license_url, source: "wikimedia_commons", source_url}`; `author` can be `null` | License and source shown as links; "Wikimedia Commons" label; "Photographer unknown" when null |
| Clean text | HTML entities (`Alfredo&amp;Sara`) | Decoded (`decodeEntities`) |
| Temperament tags | Mixed case (`"alert"` / `"Alert"`) | Capitalised and de-duplicated case-insensitively, so chips aren't split by case |

These are locked in by `src/__tests__/realApi.test.ts`, which uses trimmed real responses.

## 13. TypeScript strictness

`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, plus ESLint `@typescript-eslint/no-explicit-any: error`. There is no `any` anywhere. `JSON.parse`, SQLite rows and fetch bodies are typed `unknown` and narrowed by guards in `utils/guards.ts`.

## 14. What I'd do next

* OS background refresh (`react-native-background-fetch`), and ETag / `If-None-Match` support if the API adds it.
* Push trait filters down to indexed SQLite columns if the dataset grows by orders of magnitude.
* Sentry for error boundaries and sync failures, with `droppedRecords` as a data-quality metric.
* Pinch-to-zoom in fullscreen, and an offline indicator on uncached gallery images.
