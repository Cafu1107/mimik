/**
 * Small dense linear algebra for the gaze model: symmetric positive-definite
 * solves via Cholesky. Matrices are row-major Float64Arrays (n×n).
 */

/** In-place Cholesky factorization A = L·Lᵀ (lower triangle). Returns false if A is not positive definite. */
export function cholesky(a: Float64Array, n: number): boolean {
  for (let j = 0; j < n; j++) {
    let d = a[j * n + j];
    for (let k = 0; k < j; k++) d -= a[j * n + k] * a[j * n + k];
    if (!(d > 1e-12)) return false;
    const ljj = Math.sqrt(d);
    a[j * n + j] = ljj;
    for (let i = j + 1; i < n; i++) {
      let s = a[i * n + j];
      for (let k = 0; k < j; k++) s -= a[i * n + k] * a[j * n + k];
      a[i * n + j] = s / ljj;
    }
  }
  return true;
}

/** Solves L·Lᵀ·x = b given the factor from cholesky(); b is overwritten with x. */
export function choleskySolve(l: Float64Array, n: number, b: Float64Array): void {
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= l[i * n + k] * b[k];
    b[i] = s / l[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < n; k++) s -= l[k * n + i] * b[k];
    b[i] = s / l[i * n + i];
  }
}

/**
 * Solves (A + λ·D)·x = b for each right-hand side, where D is the identity
 * except D[0][0] = 0 (the bias is never shrunk). A is not modified.
 */
export function ridgeSolve(a: Float64Array, n: number, lambda: number, rhs: Float64Array[]): Float64Array[] | null {
  const m = new Float64Array(a);
  for (let i = 1; i < n; i++) m[i * n + i] += lambda;
  // A tiny jitter keeps a singular bias row (no samples) solvable.
  m[0] += 1e-9;
  if (!cholesky(m, n)) return null;
  return rhs.map((b) => {
    const x = new Float64Array(b);
    choleskySolve(m, n, x);
    return x;
  });
}
