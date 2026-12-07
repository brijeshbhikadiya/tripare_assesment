/**
 * Scroll benchmark built on FlashList's `useBenchmark`: auto-scrolls the whole list
 * (3 passes) and reports JS-thread FPS (avg / min). Enabled with ENABLE_BENCHMARK=true.
 *
 * JS FPS is what drops when rows are expensive to render, so it is the number this app controls.
 * UI-thread FPS (native rendering) is read from the Perf Monitor, Xcode Instruments or Android GPU
 * rendering profile. See docs/PERFORMANCE.md §4.
 */
import { useBenchmark, type BenchmarkResult, type FlashListRef } from '@shopify/flash-list';
import { useCallback, useState, type RefObject } from 'react';

import { summarizeBenchmark, type ScrollBenchmarkSummary } from '../perf/benchmarkVerdict';

export function useScrollBenchmark<T>(listRef: RefObject<FlashListRef<T> | null>) {
  const [summary, setSummary] = useState<ScrollBenchmarkSummary | null>(null);
  const onResult = useCallback((result: BenchmarkResult) => {
    const s = summarizeBenchmark(result);
    console.info('[benchmark]', JSON.stringify({ averageFps: s.averageFps, minFps: s.minFps, passed: s.passed }));
    console.info(s.details);
    setSummary(s);
  }, []);
  // FlashList's d.ts predates React 19 refs (`RefObject<T | null>`), but its runtime checks
  // `if (flashListRef.current)` before every use, so passing a not-yet-attached ref is safe.
  const benchRef = listRef as RefObject<FlashListRef<T>>;
  const { startBenchmark, isBenchmarkRunning } = useBenchmark(benchRef, onResult, {
    startManually: true,
    repeatCount: 3,
    speedMultiplier: 1,
  });
  return { startBenchmark, isBenchmarkRunning, summary, clearSummary: () => setSummary(null) };
}
