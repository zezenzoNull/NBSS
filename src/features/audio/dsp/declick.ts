import type { ProcessingControl } from './types'
/* Godsill/Rayner AR residual detection and LSAR missing-sample interpolation.
 * Algorithm port inspired by Gregory Burlet's MIT audio-restore. See AUDIO_DSP.md
 * and ../LICENSE-audio-restore.txt for attribution and retained permission notice. */
export interface Gap { start: number; end: number }
export function median(values: ArrayLike<number>): number {
  const v = Array.from(values).sort((a, b) => a - b), n = v.length
  return n ? (v[(n - 1) >> 1] + v[n >> 1]) * 0.5 : 0
}
/** Autocorrelation + stabilized Levinson-Durbin; coefficients describe prediction error. */
export function arModel(x: ArrayLike<number>, order = 24, excluded?: (i: number) => boolean): Float64Array {
  if (excluded) {
    // Covariance fit uses only fully observed AR equations. Pairwise omission of
    // clipped samples biases the autocorrelation and can create unstable fits.
    let longest = 0, run = 0
    for (let i = 0; i < x.length; i++) { run = excluded(i) ? 0 : run + 1; longest = Math.max(longest, run) }
    const p = Math.min(order, Math.max(1, longest - 2)), h = new Float64Array(p * p), rhs = new Float64Array(p)
    for (let t = p; t < x.length; t++) {
      let valid = true; for (let j = 0; j <= p; j++) if (excluded(t - j)) { valid = false; break }
      if (!valid) continue
      for (let i = 0; i < p; i++) { rhs[i] -= x[t] * x[t - i - 1]; for (let j = 0; j <= i; j++) h[i * p + j] += x[t - i - 1] * x[t - j - 1] }
    }
    const ridge = Math.max(1e-12, h[0] * 1e-8)
    for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) { let v = h[i * p + j] + (i === j ? ridge : 0); for (let k = 0; k < j; k++) v -= h[i * p + k] * h[j * p + k]; h[i * p + j] = i === j ? Math.sqrt(Math.max(v, ridge)) : v / h[j * p + j] }
    const a = new Float64Array(p + 1); a[0] = 1
    for (let i = 0; i < p; i++) { let v = rhs[i]; for (let j = 0; j < i; j++) v -= h[i * p + j] * a[j + 1]; a[i + 1] = v / h[i * p + i] }
    for (let i = p - 1; i >= 0; i--) { let v = a[i + 1]; for (let j = i + 1; j < p; j++) v -= h[j * p + i] * a[j + 1]; a[i + 1] = v / h[i * p + i] }
    return a
  }
  const r = new Float64Array(order + 1), a = new Float64Array(order + 1); a[0] = 1
  for (let lag = 0; lag <= order; lag++) {
    let count = 0
    for (let i = order; i < x.length; i++) { r[lag] += x[i] * x[i - lag]; count++ }
    r[lag] /= Math.max(1, count)
  }
  let error = r[0] * 1.000001 + 1e-12
  for (let m = 1; m <= order; m++) {
    let v = r[m]
    for (let j = 1; j < m; j++) v += a[j] * r[m - j]
    const k = Math.max(-0.995, Math.min(0.995, -v / error)), prev = a.slice()
    a[m] = k
    for (let j = 1; j < m; j++) a[j] = prev[j] + k * prev[m - j]
    error = Math.max(1e-15, error * (1 - k * k))
  }
  return a
}
/** Solve (A_M' A_M) x_M = -A_M' A_K x_K using Cholesky; no explicit inverse.
 * A is the banded Toeplitz AR residual operator; only gap-sized normal equations exist. */
export function interpolateAR(x: Float32Array, start: number, end: number, a: Float64Array, clipLevel?: number): void {
  const n = end - start, p = a.length - 1
  if (!n || start < p || end + p >= x.length) return
  const matrix = new Float64Array(n * n), rhs = new Float64Array(n)
  for (let t = start; t < end + p; t++) {
    let known = 0
    for (let k = 0; k <= p; k++) if (t - k < start || t - k >= end) known += a[k] * x[t - k]
    const lo = Math.max(start, t - p), hi = Math.min(end - 1, t)
    for (let i = lo; i <= hi; i++) {
      const u = i - start, c = a[t - i]; rhs[u] -= c * known
      for (let j = lo; j <= hi; j++) matrix[u * n + j - start] += c * a[t - j]
    }
  }
  const original = x.slice(start, end)
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let sum = matrix[i * n + j]
    for (let k = 0; k < j; k++) sum -= matrix[i * n + k] * matrix[j * n + k]
    matrix[i * n + j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / matrix[j * n + j]
  }
  const solved = new Float64Array(n)
  for (let i = 0; i < n; i++) { let v = rhs[i]; for (let j = 0; j < i; j++) v -= matrix[i * n + j] * solved[j]; solved[i] = v / matrix[i * n + i] }
  for (let i = n - 1; i >= 0; i--) { let v = solved[i]; for (let j = i + 1; j < n; j++) v -= matrix[j * n + i] * solved[j]; solved[i] = v / matrix[i * n + i] }
  if (clipLevel !== undefined) {
    // Projected coordinate minimisation of the original quadratic under sign/level constraints.
    const h = new Float64Array(n * n)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k <= Math.min(i, j); k++) h[i * n + j] += matrix[i * n + k] * matrix[j * n + k]
    for (let iter = 0; iter < 12; iter++) for (let i = 0; i < n; i++) {
      let v = rhs[i]; for (let j = 0; j < n; j++) if (i !== j) v -= h[i * n + j] * solved[j]
      const sign = Math.sign(original[i]) || 1; solved[i] = sign * Math.max(clipLevel, sign * v / h[i * n + i])
    }
  }
  for (let i = 0; i < n; i++) if (Number.isFinite(solved[i])) x[start + i] = solved[i]
}
export function detectClicks(x: Float32Array, rate: number, sensitivity = 0.5, control?: ProcessingControl): Gap[] {
  const block = 2048, p = 24, maxGap = Math.round(rate * 0.0025), flags = new Uint8Array(x.length), k = 12 - 5 * sensitivity
  for (let start = 0; start < x.length; start += block) {
    control?.checkpoint?.()
    const lo = Math.max(0, start - 128), hi = Math.min(x.length, start + block + 128), data = x.subarray(lo, hi), a = arModel(data, p)
    const residual = new Float64Array(data.length), magnitudes: number[] = []
    for (let i = p; i < data.length - p; i++) { let f = data[i], b = data[i]; for (let j = 1; j <= p; j++) { f += a[j] * data[i - j]; b += a[j] * data[i + j] }; residual[i] = Math.min(Math.abs(f), Math.abs(b)); magnitudes.push(residual[i]) }
    const mad = median(magnitudes) * 1.4826, threshold = Math.max(0.003, mad * k)
    for (let i = Math.max(p, start - lo); i < Math.min(data.length - p, start + block - lo); i++) if (residual[i] > threshold) {
      let local = 0, signal = 0
      for (let j = Math.max(p, i - 64); j <= Math.min(data.length - p - 1, i + 64); j++) { local += residual[j] ** 2; signal += data[j] ** 2 }
      // Noise/percussion has a distributed residual; a click has an isolated high crest.
      if (residual[i] < 5.5 * Math.sqrt(local / 129)) continue
      // A poor AR fit to a rich, sustained harmonic stack can have sharp residual
      // peaks although the actual waveform is smooth. Require a physical impulse.
      const curvature = Math.abs(data[i - 1] - 2 * data[i] + data[i + 1])
      if (curvature < Math.max(0.015, Math.sqrt(signal / 129) * (0.45 - 0.15 * sensitivity))) continue
      for (let j = Math.max(0, lo + i - 1); j <= Math.min(x.length - 1, lo + i + 1); j++) flags[j] = 1
    }
  }
  const gaps: Gap[] = []
  for (let i = 0; i < flags.length;) { if (!flags[i]) { i++; continue }; const start = i; while (flags[i]) i++; if (i - start <= maxGap) gaps.push({ start, end: i }) }
  return gaps
}
export function declick(x: Float32Array, rate: number, sensitivity = 0.5, control?: ProcessingControl): { audio: Float32Array; repaired: number; gaps: Gap[] } {
  const gaps = detectClicks(x, rate, sensitivity, control), out = x.slice(); let repaired = 0
  for (const { start, end } of gaps) {
    control?.checkpoint?.()
    if (start < 32 || end + 32 >= x.length) continue
    const lo = Math.max(0, start - 256), hi = Math.min(x.length, end + 256)
    const a = arModel(x.subarray(lo, hi), 24, i => lo + i >= start - 24 && lo + i < end + 24)
    interpolateAR(out, start, end, a); repaired++
  }
  return { audio: out, repaired, gaps }
}
