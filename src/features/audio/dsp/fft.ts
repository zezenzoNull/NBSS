/** Cached iterative radix-2 FFT; real input uses the same in-place butterfly kernel. */
export class FFT {
  readonly size: number
  private readonly reverse: Uint32Array
  private readonly cos: Float64Array
  private readonly sin: Float64Array
  constructor(size: number) {
    if (size < 2 || (size & (size - 1))) throw new Error('FFT size must be a power of two.')
    this.size = size
    this.reverse = new Uint32Array(size)
    this.cos = new Float64Array(size / 2); this.sin = new Float64Array(size / 2)
    const bits = Math.log2(size)
    for (let i = 0; i < size; i++) {
      let n = i, j = 0
      for (let k = 0; k < bits; k++) { j = (j << 1) | (n & 1); n >>>= 1 }
      this.reverse[i] = j
    }
    for (let i = 0; i < size / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / size); this.sin[i] = Math.sin(2 * Math.PI * i / size) }
  }
  transform(re: Float64Array, im: Float64Array, inverse = false): void {
    const n = this.size
    if (re.length !== n || im.length !== n) throw new Error('FFT buffer size mismatch.')
    for (let i = 0; i < n; i++) {
      const j = this.reverse[i]
      if (j > i) { const r = re[i], v = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = r; im[j] = v }
    }
    for (let span = 2; span <= n; span *= 2) {
      const half = span / 2, step = n / span
      for (let start = 0; start < n; start += span) for (let j = 0; j < half; j++) {
        const t = j * step, c = this.cos[t], s = inverse ? this.sin[t] : -this.sin[t]
        const k = start + j, l = k + half, r = c * re[l] - s * im[l], v = s * re[l] + c * im[l]
        re[l] = re[k] - r; im[l] = im[k] - v; re[k] += r; im[k] += v
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
  }
  real(input: ArrayLike<number>): { re: Float64Array; im: Float64Array } {
    const re = new Float64Array(this.size), im = new Float64Array(this.size)
    for (let i = 0; i < Math.min(input.length, this.size); i++) re[i] = input[i]
    this.transform(re, im); return { re, im }
  }
}
const cache = new Map<number, FFT>()
export function getFFT(n: number): FFT { let f = cache.get(n); if (!f) { f = new FFT(n); cache.set(n, f) }; return f }
