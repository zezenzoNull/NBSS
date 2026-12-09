import type { AudioData } from './types'
import { resample } from './resample'

/** Linked-channel WSOLA. Correlation aligns overlapping grains; pitch is not resampled.
 * 40 ms grains / 10 ms synthesis hop, with a 12 ms search around the analysis clock.
 * Stereo uses one alignment for both channels to preserve the stereo image. */
export function timeStretch(a: AudioData, factor: number): AudioData {
  if (!Number.isFinite(factor) || factor < 0.5 || factor > 2)
    throw new Error('Stretch must be 50–200%.')
  if (factor === 1) return { sampleRate: a.sampleRate, channels: a.channels.map((c) => c.slice()) }
  const length = a.channels[0].length,
    target = Math.round(length * factor)
  const size = Math.max(32, Math.round(a.sampleRate * 0.04)),
    hop = Math.floor(size / 4)
  const search = Math.round(a.sampleRate * 0.012)
  const out = a.channels.map(() => new Float32Array(target)),
    weights = new Float32Array(target)
  const window = Float32Array.from(
    { length: size },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size)
  )
  let previous = 0
  for (let dest = -hop; dest < target; dest += hop) {
    const expected = Math.round(dest / factor)
    let best = expected,
      bestScore = -Infinity
    if (dest > 0 && length > size) {
      // Coarse lag search, then sample-accurate refinement; normalize to avoid loudness bias.
      const score = (pos: number) => {
        let dot = 0,
          energyA = 1e-20,
          energyB = 1e-20
        for (let i = 0; i < size - hop && dest + i < target; i += 4) {
          const ref = a.channels[0][previous + hop + i] ?? 0,
            v = a.channels[0][pos + i] ?? 0
          dot += ref * v
          energyA += ref * ref
          energyB += v * v
        }
        return dot / Math.sqrt(energyA * energyB) - 1e-6 * Math.abs(pos - expected)
      }
      const lo = Math.max(0, expected - search),
        hi = Math.min(length - size, expected + search)
      for (let pos = lo; pos <= hi; pos += 4) {
        const s = score(pos)
        if (s > bestScore) {
          bestScore = s
          best = pos
        }
      }
      const coarse = best
      for (let pos = Math.max(lo, coarse - 3); pos <= Math.min(hi, coarse + 3); pos++) {
        const s = score(pos)
        if (s > bestScore) {
          bestScore = s
          best = pos
        }
      }
    }
    previous = best
    for (let i = Math.max(0, -dest); i < size && dest + i < target; i++) {
      weights[dest + i] += window[i]
      for (let c = 0; c < out.length; c++)
        out[c][dest + i] += (a.channels[c][best + i] ?? 0) * window[i]
    }
  }
  for (const channel of out)
    for (let i = 0; i < target; i++) channel[i] /= Math.max(1e-12, weights[i])
  return { sampleRate: a.sampleRate, channels: out }
}

/** Stretch before bandlimited resampling; keep the original duration and sample clock. */
export function pitchShift(a: AudioData, semitones: number): AudioData {
  if (!Number.isFinite(semitones) || Math.abs(semitones) > 12)
    throw new Error('Pitch shift must be within ±12 semitones.')
  const ratio = 2 ** (semitones / 12),
    stretched = timeStretch(a, ratio)
  const shifted = resample({ ...stretched, sampleRate: a.sampleRate * ratio }, a.sampleRate)
  return {
    sampleRate: a.sampleRate,
    channels: shifted.channels.map((c) => {
      const out = new Float32Array(a.channels[0].length)
      out.set(c.subarray(0, out.length))
      return out
    }),
  }
}
