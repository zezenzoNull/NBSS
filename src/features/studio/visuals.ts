import type { AudioData } from '../audio/dsp/types'
import { getFFT } from '../audio/dsp/fft'
import { fftSize, sqrtHann } from '../audio/dsp/stft'

export function captureProfile(a: AudioData): number[] {
  const n = fftSize(a.sampleRate),
    window = sqrtHann(n),
    fft = getFFT(n)
  const power = new Float64Array(n / 2 + 1),
    re = new Float64Array(n),
    im = new Float64Array(n)
  let count = 0
  const frames = Math.max(1, Math.ceil(a.channels[0].length / (n / 4)))
  // Bounded CPU on very large selections; unlike the auto estimator, use ALL
  // sampled frames here, because the user explicitly selected a noiseprint.
  const stride = Math.max(1, Math.ceil(frames / 256))
  for (const c of a.channels)
    for (let f = 0; f < frames; f += stride) {
      const start = Math.min(Math.max(0, c.length - n), (f * n) / 4)
      for (let i = 0; i < n; i++) re[i] = (c[start + i] ?? 0) * window[i]
      im.fill(0)
      fft.transform(re, im)
      for (let k = 0; k < power.length; k++) power[k] += re[k] ** 2 + im[k] ** 2
      count++
    }
  return Array.from(power, (v) => v / Math.max(1, count))
}
export function averageSpectrum(a: AudioData): Float32Array {
  const p = captureProfile(a),
    n = (p.length - 1) * 2
  return Float32Array.from(p, (v) => 10 * Math.log10(Math.max(1e-14, (v * 8) / (n * n))))
}
const anchors = [
  [0, 0, 4],
  [28, 16, 68],
  [79, 18, 123],
  [129, 37, 129],
  [181, 54, 122],
  [229, 80, 100],
  [251, 135, 97],
  [254, 194, 135],
  [252, 253, 191],
]
export const heatLut = Array.from({ length: 256 }, (_, i) => {
  const x = (i / 255) * (anchors.length - 1),
    k = Math.min(anchors.length - 2, Math.floor(x)),
    t = x - k
  return anchors[k].map((v, c) => Math.round(v + t * (anchors[k + 1][c] - v)))
})
export interface SpectrogramOptions {
  start: number
  end: number
  width: number
  height: number
  size: number
  rangeDb: number
  log: boolean
}
export interface SpectrogramTile {
  pixels: Uint8ClampedArray
  width: number
  height: number
  options: SpectrogramOptions
}
/** Viewport-sized raster tile. Each column samples a Hann-windowed STFT frame;
 * cache lives in the worker. Rendering and memory are bounded by viewport pixels. */
export function spectrogramTile(a: AudioData, o: SpectrogramOptions): SpectrogramTile {
  const { width, height, size: n } = o,
    pixels = new Uint8ClampedArray(width * height * 4)
  const fft = getFFT(n),
    window = sqrtHann(n),
    re = new Float64Array(n),
    im = new Float64Array(n)
  for (let x = 0; x < width; x++) {
    const start = Math.round(o.start + ((o.end - o.start) * (x + 0.5)) / width - n / 2)
    for (let i = 0; i < n; i++) {
      let v = 0
      for (const c of a.channels) v += (c[start + i] ?? 0) / a.channels.length
      re[i] = v * window[i]
    }
    im.fill(0)
    fft.transform(re, im)
    for (let y = 0; y < height; y++) {
      const fraction = 1 - y / Math.max(1, height - 1)
      const hz = o.log ? 20 * (a.sampleRate / 40) ** fraction : (fraction * a.sampleRate) / 2
      const k = Math.min(n / 2, Math.round((hz * n) / a.sampleRate))
      const db = 20 * Math.log10(Math.max(1e-12, (Math.hypot(re[k], im[k]) * 2.828) / n))
      const color =
        heatLut[Math.round(Math.max(0, Math.min(1, (db + o.rangeDb) / o.rangeDb)) * 255)]
      const p = (y * width + x) * 4
      pixels[p] = color[0]
      pixels[p + 1] = color[1]
      pixels[p + 2] = color[2]
      pixels[p + 3] = 255
    }
  }
  return { pixels, width, height, options: o }
}
