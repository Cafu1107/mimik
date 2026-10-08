export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Linear-interpolated percentile, p in [0, 1]. Returns NaN for empty input. */
export function percentile(values: readonly number[], p: number): number {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (xs.length === 0) return Number.NaN;
  const idx = clamp(p, 0, 1) * (xs.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return xs[lo] + (xs[hi] - xs[lo]) * (idx - lo);
}

export function median(values: readonly number[]): number {
  return percentile(values, 0.5);
}

/** Mean of the highest `fraction` of values (robust "typical peak"). */
export function topMean(values: readonly number[], fraction: number): number {
  const xs = values.filter(Number.isFinite).sort((a, b) => b - a);
  if (xs.length === 0) return Number.NaN;
  const n = Math.max(1, Math.round(xs.length * fraction));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += xs[i];
  return sum / n;
}
