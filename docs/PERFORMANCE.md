# Performance report

> **Measured on 2026-12-07** with a **Release** build on the iOS 26.2 simulator (iPhone 17 Pro, Apple-silicon Mac) after one full sync, unless a row says otherwise. Rows marked _not measured_ still need a manual run (procedures below). Simulator numbers approximate a device: CPU is the Mac's, and memory includes some simulator-only overhead (~14 MB of `dyld private memory`).

## Targets

| Metric | Target | Result |
|---|---|---|
| Initial load (cached) → interactive | < 3 s | ✅ **0.24–0.56 s** process start → list interactive (JS part 173–308 ms), 3 cold starts (§0) |
| List scroll | 60 fps sustained | ✅ **60 fps avg / 59.9 fps min** (JS thread), 3 auto-scroll passes over all 283 rows (§4.2) |
| Memory, normal use | < 150 MB | ✅ **53 MB** idle after cold launch; **peak 144 MB, settles at 138 MB** during the 3-pass full-list scroll benchmark (§3) |
| Main JS bundle | — | **measured: 1.48 MB minified JS → 2.18 MB Hermes bytecode, per platform** |

## 0. Startup time (<3 s to interactive with cached data)

* **JS side (built in):** `src/perf/startup.ts` is imported first in `index.js` and starts a clock. The list's FlashList `onLoad` reports, once, the time from JS start to the first frame with rows. It's printed in the Metro log as `[perf] time-to-interactive: N ms from JS start to list with 292 items …`. It only fires when rows render from cache; an empty first launch isn't the cached case.
* **Native launch (before JS):**
  * iOS: Xcode → Product → Profile → **App Launch** template.
  * Android: `adb shell am start -W -n com.triparedogbreeds/.MainActivity` → `TotalTime`.
* How the iOS numbers were taken: `log stream` on the simulator, process killed, `simctl launch`; *total* = first log line of the new process → the `[perf]` line. Native launch = total − JS part.
* **Total = native launch + JS → list.** Measure on a release build, after one successful sync, with the app killed first (cold start).

| Device / build | Native launch | JS → list | Total | Target |
|---|---|---|---|---|
| iOS simulator, release (3 cold starts) | ~70–250 ms | 173–308 ms | **240–558 ms** | < 3000 ms ✅ |
| Android emulator, release | _not measured_ | _not measured_ | _not measured_ | < 3000 ms |

Why it is fast: the network is never on the startup path. Bootstrap does one SQLite read (283 rows over JSI) plus normalisation, before any fetch.

## 1. Bundle analysis

```bash
npm run bundle:size        # minified JS bundle per platform → dist/
npm run analyze:bundle     # per-package breakdown (scripts/bundle-breakdown.js, decodes the source map)
# Hermes bytecode (what a release build ships):
node_modules/hermes-compiler/hermesc/<osx|linux64>-bin/hermesc -emit-binary -O -out dist/main.ios.hbc dist/main.ios.jsbundle
```

**Measured** (iOS production bundle, `--dev false --minify true`; Android is within 1 KB):

| Package | Size (minified JS) | Share |
|---|---|---|
| react-native | 666.2 KB | 44.1% |
| @react-navigation/core | 97.0 KB | 6.4% |
| @shopify/flash-list | 74.4 KB | 4.9% |
| app: src/ | 70.3 KB | 4.7% |
| @tanstack/query-core | 61.2 KB | 4.0% |
| @react-native/virtualized-lists | 54.9 KB | 3.6% |
| react-native-screens | 45.8 KB | 3.0% |
| react-native-blob-util | 40.9 KB | 2.7% |
| @react-navigation/elements | 38.0 KB | 2.5% |
| (other / runtime) | 33.4 KB | 2.2% |
| @react-navigation/native | 25.9 KB | 1.7% |
| react-native-tab-view | 21.5 KB | 1.4% |
| 38 other packages | 178.5 KB | 11.8% |
| **Total** | **1511.0 KB** | 100% |

Reading it:
* **The React Native runtime itself is 44%** (renderer, core components, polyfills). That is fixed cost for any RN app.
* **Navigation (~200 KB across `@react-navigation/*`, screens and tab-view)** is the largest choice we made. It's the standard; a hand-rolled navigator would save little and lose type safety and native transitions.
* **App code is 70 KB (4.7%)**. It's lean because domain logic is plain TypeScript with no heavy utility libraries.
* **TanStack Query (~74 KB with the React bindings)** is the one dependency that could be replaced by a ~30-line custom hook (it's only used for detail refresh). It was kept for dedup, reconnect and focus refetch, and familiarity.
* Native code (op-sqlite, FastImage, blob-util) is **not** in the JS bundle; it lives in the app binary.

## 2. Profiler: full 283-breed list render

1. Run `npm run ios:release` (or `android:release`) and keep Metro running with `npm start`.
2. Open React DevTools with `j` in the Metro terminal, then go to **Profiler** and record. Cold-start the list, then clear filters so all 283 rows are in `data`.
3. Screenshot the flame graph and commit it as `docs/img/profiler-list.png`.

What to look for: FlashList renders only the visible window plus its draw distance (~30 `BreedRow`s with `drawDistance={600}`), not 283. Each row commit should be well under 1 ms. Sync page merges should not re-render unchanged rows, because summary identity is preserved.

**Full 283-breed list** (Debug build; recorded by clearing a no-match search so all 283 breeds return to `data`; commit triggered by `BreedListScreen`):

![Profiler: full list render](img/profiler-list.png)

* `FlashList` mounts **~30 `ViewHolder → BreedRow` subtrees**: the ~9 visible rows plus the 600 px draw distance. The other ~250 rows aren't rendered until scrolled near.
* Commit render time is **97 ms in a Debug build**. That's a one-off when the list remounts from empty, not a per-frame cost: Debug runs unoptimized JS with dev checks, and the Release scroll benchmark holds 60 fps / 59.9 min (§4). One row's `Text` took 23.7 ms of that, which is the first-layout text measurement in Debug; the other rows are ~0.5–1 ms each.

**Typing in search** (Debug build, commit triggered by `InternalTextInput`; render 11.3 ms in Debug):

![Profiler: typing in search](img/profiler-typing.png)

Under `ViewHolderCollection`, nearly every `ViewHolder` is **greyed out (did not render)**. Only a couple of `BreedRow`s re-rendered, because `React.memo` rows receive identity-stable summaries, so a keystroke costs a few rows, not the window.

*How to reproduce:* type `zzz` (no matches), start recording, tap ✕ to clear the search, stop, and select the tallest commit.

## 3. Memory during scroll

* **iOS:** Xcode → Open Developer Tool → Instruments → *Allocations* (or Debug Navigator → Memory while running from Xcode). Fling-scroll top→bottom→top 3 times, then open and close 5 galleries.
* **Android:** Android Studio → Profiler → Memory. Same script.
* **Quick number on the iOS simulator** (sim apps are host processes): `footprint $(pgrep -f TripareDogBreeds.app/TripareDogBreeds) | grep phys_footprint`.

| Scenario | iOS | Android |
|---|---|---|
| Idle on list after launch | **53 MB** (Release). For comparison a Debug build is 172 MB | _not measured_ |
| Peak during 3× full-list scroll (benchmark) | **144 MB peak, 138 MB settled** (was 153 / 151 MB before the fix below) | _not measured_ |
| After 5 galleries opened/closed | _not measured_ | _not measured_ |

![Memory](img/memory-scroll.png)

*Chart: `phys_footprint` of the app process sampled every 0.5 s with macOS `footprint` (simulator apps are host processes) while `scripts/maestro/scroll-benchmark.yaml` ran.*

**Fix found while measuring.** The first Release run peaked at **153 MB** and stayed at 151 MB after scrolling. `footprint` showed 41 MB of `MALLOC_LARGE` in 270 regions of ~152 KB, which is one decoded 200×200 RGBA thumbnail each. SDWebImage (FastImage's iOS engine) keeps every decoded image in an **unbounded** memory cache. `AppDelegate.swift` now caps it at 32 MB (`SDImageCache.shared.config.maxMemoryCost`). The disk tiers still hold everything for offline use. Result: `MALLOC_LARGE` 41 → 29 MB, peak 153 → 144 MB, with no FPS change (60 / 59.9 both runs). Android's Glide already sizes its memory cache from the device's memory class.

Why memory stays bounded: list rows decode 56 px thumbnails only. Gallery `FlatList` uses `windowSize=3` and `initialNumToRender=1`. `ProgressiveImage` unmounts the placeholder bitmap once the target loads. Large images load only on demand. `memoryWarning` calls `FastImage.clearMemoryCache()`. The disk thumbnail cache is capped by LRU.

## 4. FPS during interactions (how 60 fps is verified)

60 fps can only be *proven* on real hardware with a **release build**; debug builds run unoptimized JS and are routinely 2–5× slower. The app has three layers of verification.

### 4.1 Guarantees checked in CI (no device needed): `src/__tests__/perf.test.ts`

| Guarantee | Why it matters for fps | Result |
|---|---|---|
| Unchanged breeds keep the **same summary object** after a sync | `React.memo` rows skip re-rendering when a background sync lands mid-scroll | ✅ asserted for all 283 rows |
| Search + filter + section-build for 283 rows | Runs on the JS thread on every debounced keystroke and filter tap | **~0.14 ms** measured (budget: 16.7 ms per frame; the test fails above 8.3 ms) |
| Full unfiltered list build (283 rows + 9 headers) | Runs on every store update | **~0.13 ms** measured |
| Benchmark verdict rule | Pass = average ≥ 57 fps **and** minimum ≥ 45 fps | ✅ unit-tested |

### 4.2 Built-in scroll benchmark (JS-thread fps)

Automated: `scripts/maestro/scroll-benchmark.yaml` launches the app, taps **Benchmark**, waits for the verdict and saves `docs/img/benchmark-result.png`.

![Benchmark result](img/benchmark-result.png)

Manual steps:

1. Set `ENABLE_BENCHMARK=true` in `.env`, then `npm start -- --reset-cache`.
2. `npm run ios:release` (or `npm run android:release`).
3. Let the first sync finish so all 283 breeds and thumbnails are cached, and clear all filters.
4. Tap **Benchmark** (top right). FlashList's `useBenchmark` auto-scrolls the whole list top↔bottom 3 times.
5. A green **PASS** or red **BELOW TARGET** bar shows the average and minimum fps; the full report is in the Metro log as `[benchmark] …`.
6. Run it twice: once with a warm cache, and once **while a sync is running** (pull-to-refresh, then tap Benchmark immediately).

### 4.3 UI-thread fps (native rendering)

* **iOS:** Xcode → Instruments → **Animation Hitches** (or Core Animation FPS) while fling-scrolling.
* **Android:** Developer options → *Profile HWUI rendering → On screen as bars*, or run `adb shell dumpsys gfxinfo com.triparedogbreeds reset`, scroll, then `adb shell dumpsys gfxinfo com.triparedogbreeds` and read **Janky frames %**.
* **Both:** Dev menu → **Perf Monitor** shows UI and JS fps live (indicative only in debug).

| Interaction | JS fps (benchmark) | UI fps / janky % |
|---|---|---|
| Auto-scroll benchmark, all 283 rows, warm cache | **60 avg / 59.9 min** ✅ (two runs, before and after the memory fix) | _not measured_ |
| Same, while a background sync completes | _not measured_ | _not measured_ |
| Typing in search (debounced 250 ms) | _not measured_ | _not measured_ |
| Toggling filters with sheet open | _not measured_ | _not measured_ |
| Swiping gallery | _not measured_ | _not measured_ |

**If a run comes in below target**, check in this order: (1) it's really a release build; (2) thumbnails are cached (first-launch scrolling also decodes network images); (3) the device isn't in low-power mode; (4) FlashList's benchmark `suggestions` in the Metro log.

## 5. Optimisations applied (and why)

1. **Slim row model** (`BreedSummary`): pre-formatted `metaLine` and search text; no nested reads in render. See DECISIONS.md §1.
2. **No remount on recycle:** list thumbnails have no `key`. FlashList reuses the native image view and only swaps `source`; a `key={url}` would destroy and recreate a native view for every recycled cell during a fling.
3. **Sync can't stutter the list:** with a warm cache, every fetched page (10 on the live API) is written to SQLite as it arrives, but merged into the store **once** (1 list re-render instead of one per page). Progressive per-page rendering is used only on first launch, when the list is empty.
4. **Idle-time image prefetch:** thumbnail warm-up starts via `requestIdleCallback`. Files download on native threads, and the JS side writes the SQLite index and runs eviction once per 24-file chunk, not per file.
5. **FlashList v2** with `getItemType` (separate recycling pools for headers and rows), sticky headers in a single list, a fixed-height row, and module-level `keyExtractor`/`getItemType` (no new closures per render).
6. **Memoized rows and stable callbacks**: `React.memo` on rows, headers and chips; `useCallback` for `renderItem` and `onPress`.
7. **Identity-preserving store updates**: unchanged summaries keep their object identity across syncs.
8. **Debounced search** (250 ms), and filtering over pre-normalized strings.
9. **Images**: correct variant per surface (56 px thumbs in rows), FastImage native decoding and caching off the JS thread, and lazy detail tabs so the gallery never loads until visited.
10. **Progressive first launch**: with an empty cache, each page is rendered as it arrives, so the first rows show after about one request.
11. **SQLite (op-sqlite, JSI)**: WAL mode, and one `executeBatch` native call per page.
