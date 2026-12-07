# Dog Breed Explorer (Tripare AI assessment)

An offline-first **React Native CLI** and TypeScript app for browsing, searching and filtering (group, size, coat, hypoallergenic, trait scores, temperament) all 283 breeds from the [Dog API v2](https://dogapi.dog/docs/api-v2).

## Quick start

```bash
npm install
cp .env.example .env
npm run ios        # or: npm run android
```

`npm run ios` installs CocoaPods automatically when they're missing or outdated (`scripts/ensure-pods.js`), then builds the app, installs it on the running simulator and starts Metro. `npm run android` does the same with Gradle. **The first native build takes a few minutes** (that's the bare React Native trade-off); after that, launches are instant and JS changes hot-reload.

**Prerequisites** (the standard [React Native environment setup](https://reactnative.dev/docs/set-up-your-environment)):

| | iOS | Android |
|---|---|---|
| Common | Node ≥ 22.11, Watchman (recommended) | Node ≥ 22.11 |
| Platform | macOS, Xcode with an iOS Simulator, Ruby + Bundler (for CocoaPods) | Android Studio, an emulator (API 24+), JDK 17, `ANDROID_HOME` set |

| Script | What it does |
|---|---|
| `npm start` | Metro bundler (`npm start -- --reset-cache` after editing `.env`) |
| `npm test` | Jest unit tests |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint (`no-explicit-any` is an error) |
| `npm run ios:release` / `android:release` | Release build for profiling |
| `npm run bundle:size` / `analyze:bundle` | Bundle size and per-package breakdown |
| `npm run pods` | Re-install CocoaPods manually (normally automatic) |
| `npm run e2e` | Maestro flow (app must be installed) |

## Architecture overview

The app is **offline-first**. The UI never waits on the network: at launch the whole catalogue is read from SQLite (op-sqlite, JSI) into a normalized Zustand store, and that is what screens render. Network work happens in a background **sync engine**. It fetches the 9 groups and every paginated breed page (the brief says 6 × 48; the live API currently serves 10 × ~30, so the page count is read from the response, never hard-coded; 3 pages in parallel), writes each page to SQLite in one native batch transaction and merges it into the store, so on first launch the list fills page by page. A failed page doesn't fail the sync: cached rows for that page are kept and a banner explains what's stale.

All API data enters as `unknown` and passes through type guards into a domain model, because the source data is inconsistent (string numbers, reversed ranges, comma-joined names, missing image variants). Each breed is then projected into a slim, pre-computed `BreedSummary` for list rows. Rows never touch the rich nested traits, origin or image payloads, which is what keeps scrolling at 60 fps. The detail screen reads the full `Breed` and refreshes it from `GET /breeds/:id` in the background via TanStack Query.

Images follow a tiered policy. List thumbnails are downloaded with react-native-blob-util into a size-bounded LRU disk cache indexed in SQLite, so the list is fully illustrated offline. Detail images use `medium` through FastImage's memory and disk cache, with the thumbnail shown underneath while it loads. `large` loads only in fullscreen (automatically on Wi-Fi, on tap on cellular).

```mermaid
flowchart LR
  API[(Dog API v2)] -->|all breed pages + groups<br/>retry · backoff · timeout| SE[Sync engine]
  SE -->|normalize unknown → domain| SE
  SE -->|executeBatch per page| DB[(SQLite · op-sqlite)]
  SE -->|upsert| ST[Zustand store<br/>byId · summaries · sync state]
  DB -->|hydrate at launch| ST
  ST --> UI[List · Filters · Detail · Banner]
  NET[NetInfo / AppState] -->|reconnect · foreground| SE
  UI -->|pull-to-refresh| SE
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full data-flow sequence diagram, schema and image strategy.

## Key technical decisions

* **State: Zustand.** The cache is a global, normalized object written from outside React by the sync engine. Zustand's `getState()` and selector subscriptions fit that with no provider or boilerplate, and the list and banner re-render independently.
* **Database: SQLite via op-sqlite.** It gives transactional page writes (one `executeBatch` per page over JSI), an LRU index for images in the same database, and raw JSON stored per row with normalisation on read, so parser fixes apply to cached data without migrations. AsyncStorage would mean rewriting one large blob, and WatermelonDB is overkill for a 283-row, read-mostly catalogue.
* **Offline sync: stale-while-revalidate.** Cached data always shows first. A sync runs on launch, reconnect, foreground and pull-to-refresh when the data is stale (6 h) or the last sync wasn't fully successful. Sync is single-flight. Partial failures are isolated per page. `lastSyncedAt` only advances on full success, and deletions are pruned only after a complete, plausible sync.

Full rationale, including the **payload-richness vs row-cost trade-off** and **why React Native CLI**, is in [docs/DECISIONS.md](docs/DECISIONS.md).

## Performance report

See [docs/PERFORMANCE.md](docs/PERFORMANCE.md). Measured on 2026-12-07: **Release** build, iOS 26.2 simulator (iPhone 17 Pro), after one full sync.

| Metric | Result |
|---|---|
| Bundle | 1.48 MB minified JS → 2.18 MB Hermes bytecode per platform. Largest: react-native 44%, navigation ~13%, flash-list 5%, app code 4.7% (full table in PERFORMANCE.md §1) |
| Startup (cached) | ✅ **0.24–0.56 s** from process start to an interactive list (JS part 173–308 ms), over 3 cold starts. Target < 3 s |
| Profiler, full 283-breed list | React DevTools (Debug build): with all 283 breeds in `data`, FlashList mounts only **~30 `BreedRow`s** (the visible window plus its 600 px draw distance), not 283. Commit render 97 ms in Debug, a one-off when the list re-mounts. ![profiler](docs/img/profiler-list.png) |
| Profiler, typing in search | Only ~2 `BreedRow`s re-render; every other row is greyed out (skipped by `React.memo` + identity-stable summaries). ![profiler typing](docs/img/profiler-typing.png) |
| Memory during scroll | ✅ **53 MB** idle; **144 MB peak / 138 MB settled** while auto-scrolling all 283 rows 3 times. Target < 150 MB. A 32 MB cap on SDWebImage's memory cache brought the peak down from 153 MB (PERFORMANCE.md §3) |
| FPS during interactions | ✅ **60 fps avg / 59.9 fps min** (JS thread), FlashList auto-scroll benchmark over all 283 rows, 3 passes |
| List derivation per update (CI-tested) | ~0.14 ms for 283 rows (frame budget 16.7 ms) |

| Memory during the scroll benchmark | Benchmark verdict |
|---|---|
| ![memory](docs/img/memory-scroll.png) | <img src="docs/img/benchmark-result.png" width="260"> |

## Screenshots

| Breed list (light) | Breed list (dark) | Filters applied |
|---|---|---|
| ![](docs/img/list-light.png) | ![](docs/img/list-dark.png) | ![](docs/img/filters.png) |

| Detail: overview | Detail: traits | Detail: gallery (with attribution) |
|---|---|---|
| ![](docs/img/detail-overview.png) | ![](docs/img/detail-traits.png) | ![](docs/img/detail-gallery.png) |

| Offline banner |
|---|
| <img src="docs/img/offline.png" width="260"> |

> All screenshots were captured from the Release build with `scripts/maestro/capture-screenshots.yaml` (run it with `-e THEME=light` and `-e THEME=dark`).

## Testing

* **Filters (Jest):** search, group, size, coat, hypoallergenic, trait thresholds and **temperament tags**.
* **Performance (Jest):** summary identity preserved across syncs (no row re-renders), list derivation within the frame budget, benchmark pass/fail rule.
* **Unit (Jest):** normalisation of messy payloads, 6-page fetch and merge (dedupe, partial failure, page-1 failure, malformed records), retry and backoff (5xx, 429 + Retry-After, timeout, no retry on 404), filters and search, size bands, sync policy, and LRU eviction.
* **E2E (Maestro):** `.maestro/browse-search-detail.yaml` covers list → search → detail → all three tabs → back.
* **CI:** `.github/workflows/ci.yml` runs type-check, lint, tests with coverage, and a production bundle build.

## Assumptions

* Units are kg and cm, as in the Dog API v2.
* **Verified against the live API** (see DECISIONS.md §12 for every difference from the brief and docs): the app handles 283 records over **10 pages of ~30** (the brief says 6×48; the page count is never hard-coded), group names with "Group"/"Class" suffixes, `coat.type: "wire"`, attribution links, mixed-case temperament tags and HTML entities. Real responses are pinned in `src/__tests__/realApi.test.ts`.
* Missing fields (e.g. origin era for some breeds) render as "Unknown" rather than being hidden or guessed.
* Size bands are derived (see DECISIONS.md §10).
