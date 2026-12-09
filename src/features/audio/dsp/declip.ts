import { arModel, interpolateAR } from './declick'
import type { Gap } from './declick'
import type { ProcessingControl } from './types'
export function clippedRuns(x: Float32Array, threshold?: number): Gap[] {
  let max = 0
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i]))
  if (max < 0.05) return []
  const level = threshold ?? Math.min(0.999, max * 0.999), gaps: Gap[] = []
  for (let i = 0; i < x.length;) {
    if (Math.abs(x[i]) < level) { i++; continue }
    const start = i, sign = Math.sign(x[i]); while (i < x.length && Math.abs(x[i]) >= level && Math.sign(x[i]) === sign) i++
    if (i - start >= 3) gaps.push({ start, end: i })
  }
  return gaps
}
export function declip(x: Float32Array, rate: number, threshold?: number, control?: ProcessingControl): { audio: Float32Array; repaired: number; skipped: number } {
  const gaps = clippedRuns(x, threshold), out = x.slice(), maxGap = Math.round(rate * 0.0025); let repaired = 0, skipped = 0
  for (const { start, end } of gaps) {
    control?.checkpoint?.()
    if (end - start > maxGap || start < 32 || end + 32 >= x.length) { skipped++; continue }
    const lo = Math.max(0, start - 384), hi = Math.min(x.length, end + 384), level = Math.abs(x[start])
    const a = arModel(x.subarray(lo, hi), 24, i => Math.abs(x[lo + i]) >= level * 0.998)
    interpolateAR(out, start, end, a, level); repaired++
  }
  return { audio: out, repaired, skipped }
}
