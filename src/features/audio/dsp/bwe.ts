import { biquad, filterInPlace } from './biquad'
import type { AudioData } from './types'
/** Explicitly synthetic, low-level nonlinear harmonic excitation above measured bandwidth. */
export function extendBandwidth(a: AudioData, bandwidthHz: number, amount: number): void {
  if (bandwidthHz >= a.sampleRate * 0.42) return
  for (const x of a.channels) {
    const band = x.slice(); filterInPlace(band, biquad('highpass', a.sampleRate, Math.max(1000, bandwidthHz * 0.45)))
    for (let i = 0; i < band.length; i++) band[i] = Math.tanh(3 * band[i]) - 3 * band[i]
    filterInPlace(band, biquad('highpass', a.sampleRate, Math.max(2000, bandwidthHz))); filterInPlace(band, biquad('lowpass', a.sampleRate, Math.min(a.sampleRate * 0.45, bandwidthHz * 1.8)))
    for (let i = 0; i < x.length; i++) x[i] += band[i] * Math.min(0.1, Math.max(0, amount) * 0.1)
  }
}
