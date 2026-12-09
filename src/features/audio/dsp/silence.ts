import { dbToGain } from './types'
import type { AudioData } from './types'
export function silenceBounds(a: AudioData, thresholdDb = -55): { start: number; end: number } {
  const n = a.channels[0].length, block = Math.max(1, Math.round(a.sampleRate * 0.01)), threshold = dbToGain(thresholdDb) ** 2
  let start = n, end = 0
  for (let off = 0; off < n; off += block) { let sum = 0; const len = Math.min(block, n - off); for (const x of a.channels) for (let i = off; i < off + len; i++) sum += x[i] ** 2; if (sum / (len * a.channels.length) > threshold) { start = Math.min(start, off); end = off + len } }
  return end ? { start, end } : { start: 0, end: n }
}
export function trimSilence(a: AudioData, thresholdDb: number, keepSec: number): { audio: AudioData; removedStartSec: number } {
  const bounds = silenceBounds(a, thresholdDb), pad = Math.round(keepSec * a.sampleRate), start = Math.max(0, bounds.start - pad), end = Math.min(a.channels[0].length, bounds.end + pad), fade = Math.round(0.01 * a.sampleRate)
  const channels = a.channels.map(x => { const y = x.slice(start, end), f = Math.min(fade, Math.floor(y.length / 2)); for (let i = 0; i < f; i++) { y[i] *= i / f; y[y.length - 1 - i] *= i / f }; return y })
  return { audio: { sampleRate: a.sampleRate, channels }, removedStartSec: start / a.sampleRate }
}
