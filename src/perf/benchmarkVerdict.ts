/** Pure pass/fail rule for the scroll benchmark (no runtime imports → unit-testable). */
import type { BenchmarkResult } from '@shopify/flash-list';

export interface ScrollBenchmarkSummary {
  averageFps: number | null;
  minFps: number | null;
  passed: boolean;
  details: string;
}

/** 60 Hz target with a small tolerance: average ≥ 57 and no sustained dip below 45. */
export const FPS_TARGET = { average: 57, minimum: 45 } as const;

export function summarizeBenchmark(result: BenchmarkResult): ScrollBenchmarkSummary {
  const averageFps = result.js?.averageFPS ?? null;
  const minFps = result.js?.minFPS ?? null;
  const passed =
    !result.interrupted &&
    averageFps !== null &&
    minFps !== null &&
    averageFps >= FPS_TARGET.average &&
    minFps >= FPS_TARGET.minimum;
  return { averageFps, minFps, passed, details: result.formattedString ?? '' };
}
