import { getFFT } from './fft'
import { processSTFT, sqrtHann } from './stft'
import type { AudioData } from './types'

export interface SpectralRect {
  start: number
  end: number
  lowHz: number
  highHz: number
  fftSize: number
}

/** Soft time/frequency edges prevent hard mask ringing. Frames use the engine's
 * padded sqrt-Hann STFT, with exactly the same overlap-add normalization. */
export function spectralAttenuate(a: AudioData, rect: SpectralRect, db: number): AudioData {
  const n = rect.fftSize,
    hop = n / 4,
    edge = Math.max(1, Math.min(n, (rect.end - rect.start) / 6))
  const floor = 10 ** (Math.min(0, db) / 20)
  return {
    sampleRate: a.sampleRate,
    channels: a.channels.map((x) =>
      processSTFT(x, n, (re, im, frame) => {
        const centre = -n + hop + frame * hop + n / 2
        const distance = Math.min(centre - rect.start, rect.end - centre)
        if (distance < 0) return
        const timeWeight = Math.min(1, distance / edge)
        for (let k = 0; k <= n / 2; k++) {
          const hz = (k * a.sampleRate) / n
          if (hz < rect.lowHz || hz > rect.highHz) continue
          const freqWeight = Math.min(
            1,
            (hz - rect.lowHz) / ((2 * a.sampleRate) / n),
            (rect.highHz - hz) / ((2 * a.sampleRate) / n)
          )
          const gain = 1 + (floor - 1) * timeWeight * Math.max(0, freqWeight)
          re[k] *= gain
          im[k] *= gain
          if (k > 0 && k < n / 2) {
            re[n - k] *= gain
            im[n - k] *= gain
          }
        }
      })
    ),
  }
}

/** Interpolate clean boundary magnitudes and advance each neighbour's phase on the
 * FFT-bin clock. Choose the nearer coherent phase prediction instead of interpolating
 * wrapped phase angles. Only spectra inside the rectangle are replaced. */
export function spectralRepair(a: AudioData, rect: SpectralRect): AudioData {
  const n = rect.fftSize,
    hop = n / 4,
    fft = getFFT(n),
    window = sqrtHann(n)
  return {
    sampleRate: a.sampleRate,
    channels: a.channels.map((x) => {
      const boundary = (centre: number) => {
        const re = new Float64Array(n),
          im = new Float64Array(n)
        for (let i = 0; i < n; i++) re[i] = (x[centre - n / 2 + i] ?? 0) * window[i]
        fft.transform(re, im)
        return { re, im, centre }
      }
      const left = boundary(Math.max(n / 2, Math.floor((rect.start - n / 2) / hop) * hop))
      const right = boundary(Math.min(x.length - n / 2, Math.ceil((rect.end + n / 2) / hop) * hop))
      const beforeLeft = boundary(left.centre - hop),
        afterRight = boundary(right.centre + hop)
      const omegaLeft = new Float64Array(n / 2 + 1),
        omegaRight = new Float64Array(n / 2 + 1)
      const wrap = (phase: number) => phase - 2 * Math.PI * Math.round(phase / (2 * Math.PI))
      for (let k = 0; k <= n / 2; k++) {
        const expected = (2 * Math.PI * k * hop) / n
        // Phase-vocoder instantaneous frequency preserves off-bin sustained tones.
        omegaLeft[k] =
          (expected +
            wrap(
              Math.atan2(left.im[k], left.re[k]) -
                Math.atan2(beforeLeft.im[k], beforeLeft.re[k]) -
                expected
            )) /
          hop
        omegaRight[k] =
          (expected +
            wrap(
              Math.atan2(afterRight.im[k], afterRight.re[k]) -
                Math.atan2(right.im[k], right.re[k]) -
                expected
            )) /
          hop
      }
      return processSTFT(x, n, (re, im, frame) => {
        const centre = -n + hop + frame * hop + n / 2
        // Include windows overlapping the damage, otherwise the burst leaks through OLA.
        if (centre < rect.start - n / 2 || centre > rect.end + n / 2) return
        const t = Math.max(
          0,
          Math.min(1, (centre - left.centre) / Math.max(1, right.centre - left.centre))
        )
        const neighbour = t < 0.5 ? left : right
        for (let k = 0; k <= n / 2; k++) {
          const hz = (k * a.sampleRate) / n
          if (hz < rect.lowHz || hz > rect.highHz) continue
          const magnitude =
            (1 - t) * Math.hypot(left.re[k], left.im[k]) + t * Math.hypot(right.re[k], right.im[k])
          const omega = neighbour === left ? omegaLeft[k] : omegaRight[k]
          const phase =
            Math.atan2(neighbour.im[k], neighbour.re[k]) + omega * (centre - neighbour.centre)
          re[k] = magnitude * Math.cos(phase)
          im[k] = magnitude * Math.sin(phase)
          if (k > 0 && k < n / 2) {
            re[n - k] = re[k]
            im[n - k] = -im[k]
          }
        }
      })
    }),
  }
}
