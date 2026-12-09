import type { AudioData } from './types'
import { filterInPlace } from './biquad'
import { kWeighting } from './loudness'
import { truePeak } from './resample'
import { detectClicks } from './declick'
import { clippedRuns } from './declip'
import { denoise } from './denoise'
import { goertzel } from './hum'

export function detectMains(a: AudioData): 50 | 60 {
  const power = (base: number) => [1, 2, 3].reduce((s, h) => s + goertzel(a.channels[0], a.sampleRate, base * h), 0)
  return power(60) > power(50) ? 60 : 50
}
/** Profile-free conservative broadband reduction, independently adjustable from noiseprint NR. */
export function dehiss(a: AudioData, reductionDb: number): AudioData {
  if (reductionDb <= 0) return { ...a, channels: a.channels.map((c) => c.slice()) }
  return denoise(a, { enabled: true, reductionDb: Math.min(6, reductionDb), smoothing: 0.92 }, 'gentle')
}
export function statistics(a: AudioData) {
  return a.channels.map((x) => {
    let peak = 0, sum = 0, energy = 0, clipped = 0, zeroCrossings = 0
    for (let i = 0; i < x.length; i++) {
      const v = x[i]
      peak = Math.max(peak, Math.abs(v)); sum += v; energy += v * v
      if (Math.abs(v) >= 1) clipped++
      if (i && ((v >= 0 && x[i - 1] < 0) || (v < 0 && x[i - 1] >= 0))) zeroCrossings++
    }
    return { peak, rms: Math.sqrt(energy / Math.max(1, x.length)), dc: sum / Math.max(1, x.length), clipped, zeroCrossings }
  })
}
export function nextProblem(a: AudioData, from: number, kind: 'clipping' | 'glitch') {
  const gaps = a.channels.flatMap((x) => kind === 'clipping' ? clippedRuns(x) : detectClicks(x, a.sampleRate, 0.6))
    .sort((a, b) => a.start - b.start)
  return gaps.find((g) => g.start >= from) ?? gaps[0]
}
export function audibleRange(a: AudioData, thresholdDb: number, keepMs: number) {
  const threshold = 10 ** (thresholdDb / 20), length = a.channels[0].length
  const audible = (i: number) => a.channels.some((c) => Math.abs(c[i]) > threshold)
  let start = 0, end = length
  while (start < end && !audible(start)) start++
  while (end > start && !audible(end - 1)) end--
  if (start === end) return { start: 0, end: 0 }
  const keep = Math.round(keepMs * a.sampleRate / 1000)
  return { start: Math.max(0, start - keep), end: Math.min(length, end + keep) }
}
export function repairShort(a: AudioData, start: number, end: number, mode: 'other' | 'interpolate' | 'replace', channel: number): AudioData {
  if (end <= start || end - start > a.sampleRate * 0.05) throw new Error('Repair needs a selection of 50 ms or less.')
  if (start < 1 || end >= a.channels[0].length) throw new Error('Repair needs clean samples on both sides.')
  if (mode === 'other' && a.channels.length !== 2) throw new Error('Copy Other Channel requires stereo.')
  if (mode === 'replace' && start < end - start) throw new Error('Replace needs an equal-length clean segment immediately before the selection.')
  const channels = a.channels.map((c) => c.slice()), x = channels[channel]
  if (!x) throw new Error('Choose an existing channel.')
  const n = end - start
  for (let i = 0; i < n; i++) x[start + i] = mode === 'other' ? a.channels[1 - channel][start + i]
    : mode === 'replace' ? a.channels[channel][start - n + i]
    : a.channels[channel][start - 1] + (a.channels[channel][end] - a.channels[channel][start - 1]) * (i + 1) / (n + 1)
  return { ...a, channels }
}

export interface LoudnessPoint { time: number; momentary: number; shortTerm: number; integrated: number; truePeak: number }
const lufs = (energy: number) => energy > 0 ? -0.691 + 10 * Math.log10(energy) : -Infinity
/** EBU R128 windows: 400 ms, 3 s; BS.1770 absolute/relative gating at 100 ms hops.
 * Worker-generated document trace; the UI reads at the live playhead, with no PCM work on the UI thread.
 */
export function loudnessTrace(a: AudioData): LoudnessPoint[] {
  const rate = a.sampleRate, length = a.channels[0].length, hop = Math.round(rate * 0.1), block = Math.round(rate * 0.4)
  if (!length) return []
  const prefix = new Float64Array(length + 1)
  for (const c of a.channels) {
    const weighted = Float64Array.from(c)
    for (const b of kWeighting(rate)) filterInPlace(weighted, b)
    for (let i = 0; i < length; i++) prefix[i + 1] += weighted[i] ** 2
  }
  for (let i = 1; i <= length; i++) prefix[i] += prefix[i - 1]
  const energy = (end: number, size: number) => (prefix[end] - prefix[Math.max(0, end - size)]) / Math.min(size, end)
  const points: LoudnessPoint[] = [], blocks: number[] = [], absolute = 10 ** ((-70 + 0.691) / 10)
  let absoluteSum = 0, absoluteCount = 0, heldPeak = 0
  for (let end = Math.min(block, length);; end = Math.min(end + hop, length)) {
    const m = energy(end, block)
    // A final partial hop is displayed but is not an extra overlapping integrated block.
    const regular = end === Math.min(block, length) || (end - block) % hop === 0
    if (regular) { blocks.push(m); if (m >= absolute) { absoluteSum += m; absoluteCount++ } }
    const gate = Math.max(absolute, absoluteCount ? absoluteSum / absoluteCount * 0.1 : absolute)
    let sum = 0, count = 0
    for (const e of blocks) if (e >= gate) { sum += e; count++ }
    // Include context around block boundaries for the four-phase FIR peak estimate.
    const previousEnd = points.length ? Math.round(points.at(-1)!.time * rate) : 0
    heldPeak = Math.max(heldPeak, truePeak(a.channels.map((c) => c.subarray(Math.max(0, previousEnd - 16), Math.min(length, end + 16)))))
    points.push({ time: end / rate, momentary: lufs(m), shortTerm: lufs(energy(end, Math.round(3 * rate))), integrated: count ? lufs(sum / count) : -Infinity, truePeak: 20 * Math.log10(heldPeak) })
    if (end === length) break
  }
  return points
}
