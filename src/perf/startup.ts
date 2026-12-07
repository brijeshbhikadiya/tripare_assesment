/**
 * Startup timing for the "<3 s to interactive (with cached data)" requirement.
 * Imported FIRST in index.js, so APP_JS_START ≈ the moment the JS bundle starts executing.
 * Native launch time before that (process start → JS) is measured separately with
 * Xcode Instruments "App Launch" / `adb shell am start -W` (see docs/PERFORMANCE.md §0).
 */
export const APP_JS_START = Date.now();

let reported = false;

export interface StartupReport {
  /** JS start → first frame of the breed list with rows */
  jsToListMs: number;
  /** FlashList's own first-layout time */
  listLayoutMs: number;
  rows: number;
}

/** Called once from the list's `onLoad`. Returns the report the first time, null afterwards. */
export function reportListInteractive(listLayoutMs: number, rows: number, now: number = Date.now()): StartupReport | null {
  if (reported || rows === 0) {
    return null; // only measure a real render of cached data
  }
  reported = true;
  const report = { jsToListMs: now - APP_JS_START, listLayoutMs: Math.round(listLayoutMs), rows };
  console.info(
    `[perf] time-to-interactive: ${report.jsToListMs} ms from JS start to list with ${rows} items ` +
      `(FlashList first layout ${report.listLayoutMs} ms) — target < 3000 ms incl. native launch`,
  );
  return report;
}
