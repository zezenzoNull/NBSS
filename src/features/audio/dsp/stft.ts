import { getFFT } from './fft'
import type { ProcessingControl } from './types'
export const fftSize = (rate: number) => 2 ** Math.round(Math.log2(2048 * rate / 48000))
export function sqrtHann(n: number): Float64Array { return Float64Array.from({ length: n }, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / n))) }
/** Frames are ephemeral. Mutate re/im to filter; padding covers the first/last sample. */
export function processSTFT(input: Float32Array, n: number, process: (re: Float64Array, im: Float64Array, frame: number) => void, control?: ProcessingControl): Float32Array {
  const hop = n / 4, window = sqrtHann(n), fft = getFFT(n), re = new Float64Array(n), im = new Float64Array(n), out = new Float32Array(input.length)
  let frame = 0
  for (let start = -n + hop; start < input.length; start += hop) {
    if ((frame & 31) === 0) control?.checkpoint?.()
    for (let i = 0; i < n; i++) re[i] = (input[start + i] ?? 0) * window[i]
    im.fill(0); fft.transform(re, im); process(re, im, frame++); fft.transform(re, im, true)
    // Four periodic sqrt-Hann windows have squared sum exactly two.
    for (let i = Math.max(0, -start); i < Math.min(n, input.length - start); i++) out[start + i] += re[i] * window[i] * 0.5
  }
  return out
}
