import { denoise } from './denoise'
import { arModel, detectClicks, interpolateAR } from './declick'
import { getFFT } from './fft'
import { fftSize, processSTFT, sqrtHann } from './stft'
import type { AudioData, RestorationSettings } from './types'

/** Add independently adjustable attack/release to the engine's custom-profile
 * Wiener result. Smooth its measured spectral gain on the original phase. */
export function denoiseWithTiming(
  a: AudioData,
  settings: RestorationSettings['denoise'],
  attackMs: number,
  releaseMs: number
): AudioData {
  const wet = denoise(a, settings, 'strong'),
    n = fftSize(a.sampleRate),
    hop = n / 4
  const fft = getFFT(n),
    window = sqrtHann(n)
  const attack = Math.exp(-hop / ((a.sampleRate * Math.max(0.1, attackMs)) / 1000))
  const release = Math.exp(-hop / ((a.sampleRate * Math.max(0.1, releaseMs)) / 1000))
  return {
    sampleRate: a.sampleRate,
    channels: a.channels.map((c, ch) => {
      const previous = new Float64Array(n / 2 + 1).fill(1),
        wr = new Float64Array(n),
        wi = new Float64Array(n)
      return processSTFT(c, n, (re, im, frame) => {
        const start = -n + hop + frame * hop
        for (let i = 0; i < n; i++) wr[i] = (wet.channels[ch][start + i] ?? 0) * window[i]
        wi.fill(0)
        fft.transform(wr, wi)
        for (let k = 0; k <= n / 2; k++) {
          const target = Math.min(
            1,
            Math.hypot(wr[k], wi[k]) / Math.max(1e-12, Math.hypot(re[k], im[k]))
          )
          const alpha = target < previous[k] ? attack : release
          const gain = (previous[k] = alpha * previous[k] + (1 - alpha) * target)
          re[k] *= gain
          im[k] *= gain
          if (k > 0 && k < n / 2) {
            re[n - k] *= gain
            im[n - k] *= gain
          }
        }
      })
    }),
  }
}

/** Existing AR detector/interpolator with a user-selected maximum gap width and
 * an optional second, blended pass for lower-level isolated crackle. */
export function repairClicks(
  x: Float32Array,
  rate: number,
  sensitivity: number,
  maxMs = 2.5,
  crackle = 0
): Float32Array {
  let out = x.slice()
  const pass = (level: number, mix: number) => {
    const input = out,
      next = input.slice()
    for (const { start, end } of detectClicks(input, rate, level)) {
      if (end - start > (rate * maxMs) / 1000 || start < 32 || end + 32 >= input.length) continue
      const lo = Math.max(0, start - 256),
        hi = Math.min(input.length, end + 256)
      const model = arModel(
        input.subarray(lo, hi),
        24,
        (i) => lo + i >= start - 24 && lo + i < end + 24
      )
      interpolateAR(next, start, end, model)
      for (let i = start; i < end; i++) next[i] = input[i] + (next[i] - input[i]) * mix
    }
    out = next
  }
  pass(sensitivity, 1)
  if (crackle > 0) pass(Math.min(1, sensitivity + crackle * 0.35), Math.min(1, crackle))
  return out
}
