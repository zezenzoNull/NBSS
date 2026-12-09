import type { AudioData } from './types'
export function removeDC(a: AudioData): void {
  for (const x of a.channels) {
    if (x.length < a.sampleRate) { let mean = 0; for (const v of x) mean += v; mean /= x.length; for (let i = 0; i < x.length; i++) x[i] -= mean }
    else { const r = Math.exp(-2 * Math.PI * 5 / a.sampleRate); let prev = x[0], y = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; y = v - prev + r * y; prev = v; x[i] = y } }
  }
}
