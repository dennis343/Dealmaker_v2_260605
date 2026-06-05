// Client-side performance monitor for the Admin and Analytics layouts.
// Keeps a small in-memory ring buffer of render samples and label-compute
// counters per page path. Read by `/admin/perf` to surface KPIs.
//
// Intentionally lightweight: no network, no localStorage, resets on reload.
// This is a developer/operator diagnostic, not a product analytics pipeline.

export type PageMetric = {
  path: string;
  renderMs: number;
  labelCompute: number;
  surface: "admin" | "analytics";
  ts: number;
};

const MAX_SAMPLES = 200;
const samples: PageMetric[] = [];
const labelCounters: Record<string, number> = {};

export function bumpLabelCompute(path: string) {
  labelCounters[path] = (labelCounters[path] ?? 0) + 1;
}

export function recordRender(input: {
  path: string;
  renderMs: number;
  surface: PageMetric["surface"];
}) {
  const m: PageMetric = {
    path: input.path,
    renderMs: Math.max(0, Math.round(input.renderMs * 100) / 100),
    labelCompute: labelCounters[input.path] ?? 0,
    surface: input.surface,
    ts: Date.now(),
  };
  samples.push(m);
  if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
}

export function getPerfSnapshot() {
  // Aggregate by path: count, avg/p95 renderMs, label-compute total.
  const byPath = new Map<string, PageMetric[]>();
  for (const s of samples) {
    const arr = byPath.get(s.path) ?? [];
    arr.push(s);
    byPath.set(s.path, arr);
  }
  const rows = Array.from(byPath.entries()).map(([path, arr]) => {
    const sorted = arr.map(a => a.renderMs).sort((a, b) => a - b);
    const avg = sorted.reduce((s, v) => s + v, 0) / sorted.length;
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    return {
      path,
      surface: arr[arr.length - 1].surface,
      samples: arr.length,
      avgMs: Math.round(avg * 100) / 100,
      p95Ms: Math.round((p95 ?? avg) * 100) / 100,
      lastMs: arr[arr.length - 1].renderMs,
      labelCompute: labelCounters[path] ?? 0,
      lastTs: arr[arr.length - 1].ts,
    };
  });
  rows.sort((a, b) => b.lastTs - a.lastTs);
  return rows;
}

export function clearPerfSamples() {
  samples.length = 0;
  for (const k of Object.keys(labelCounters)) delete labelCounters[k];
}
