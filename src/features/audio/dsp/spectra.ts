import { getFFT } from './fft'
import { fftSize, sqrtHann } from './stft'
import { median } from './declick'
import type { AudioData, ProcessingControl } from './types'
export interface SpectralSummary { size: number; average: Float32Array; noise: Float32Array; frameRms: number[] }
/** Bounded-memory sampling across the entire song; quiet frames selected using every channel. */
export function spectralSummary(a: AudioData, control?: ProcessingControl): SpectralSummary {
  const n = fftSize(a.sampleRate), hop = n / 4, x = a.channels[0], frames: { start: number; rms: number }[] = []
  for (let start = 0; start < x.length; start += hop) {
    let sum = 0, len = Math.min(n, x.length - start)
    for (const ch of a.channels) for (let i = 0; i < len; i++) sum += ch[start + i] ** 2
    frames.push({ start, rms: Math.sqrt(sum / (len * a.channels.length)) })
  }
  const sorted = [...frames].sort((a, b) => a.rms - b.rms), quiet = sorted.slice(0, Math.max(1, Math.ceil(frames.length * 0.1)))
  const fft = getFFT(n), win = sqrtHann(n), re = new Float64Array(n), im = new Float64Array(n), bins = n / 2 + 1, average = new Float32Array(bins)
  const spectrum = (start: number) => {
    const power = new Float32Array(bins)
    for (const ch of a.channels) {
      for (let i = 0; i < n; i++) re[i] = (ch[start + i] ?? 0) * win[i]
      im.fill(0); fft.transform(re, im)
      for (let k = 0; k < bins; k++) power[k] += (re[k] ** 2 + im[k] ** 2) / a.channels.length
    }
    return power
  }
  const stride = Math.max(1, Math.ceil(frames.length / 512)); let count = 0
  for (let f = 0; f < frames.length; f += stride) { control?.checkpoint?.(); const power = spectrum(frames[f].start); for (let k = 0; k < bins; k++) average[k] += power[k]; count++ }
  for (let k = 0; k < bins; k++) average[k] /= count
  const samples: Float32Array[] = [], qStride = Math.max(1, Math.ceil(quiet.length / 64))
  for (let f = 0; f < quiet.length; f += qStride) samples.push(spectrum(quiet[f].start))
  const raw = new Float32Array(bins), noise = new Float32Array(bins)
  for (let k = 0; k < bins; k++) raw[k] = median(samples.map(s => s[k])) / Math.LN2
  // A quiet musical frame is not a noise-only frame: reject narrow harmonic peaks.
  for (let k = 0; k < bins; k++) noise[k] = Math.min(raw[k], median(raw.subarray(Math.max(0, k - 7), Math.min(bins, k + 8))) * 1.1)
  return { size: n, average, noise, frameRms: sorted.map(f => f.rms) }
}
export function peakEnvelope(a: AudioData, points = 1600): Float32Array {
  const n = a.channels[0].length, out = new Float32Array(points * 2)
  for (let p = 0; p < points; p++) { let min = 0, max = 0; for (let i = Math.floor(p * n / points); i < Math.floor((p + 1) * n / points); i++) for (const ch of a.channels) { min = Math.min(min, ch[i]); max = Math.max(max, ch[i]) }; out[p * 2] = min; out[p * 2 + 1] = max }
  return out
}
