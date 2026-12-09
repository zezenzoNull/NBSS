import { biquad, filterInPlace } from './biquad'
import type { AudioData } from './types'
export function goertzel(x: Float32Array, rate: number, hz: number, start = 0, length = Math.min(x.length - start, rate * 2)): number {
  const c = 2 * Math.cos(2 * Math.PI * hz / rate); let s1 = 0, s2 = 0
  for (let i = 0; i < length; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / Math.max(1, length - 1)), s = x[start + i] * w + c * s1 - s2; s2 = s1; s1 = s }
  return Math.max(0, (s1 * s1 + s2 * s2 - c * s1 * s2) * 16 / (length * length))
}
export function detectHumHarmonics(a: AudioData, base: 50 | 60, count = 8): number[] {
  const found: number[] = [], x = a.channels[0], start = Math.max(0, Math.floor((x.length - a.sampleRate * 2) / 2))
  let programmePower = 0; const length = Math.min(x.length - start, a.sampleRate * 2)
  for (let i = start; i < start + length; i++) programmePower += x[i] ** 2
  programmePower /= Math.max(1, length)
  for (let h = 1; h <= count && base * h <= 1000 && base * h < a.sampleRate / 2; h++) {
    const hz = base * h, energy = goertzel(x, a.sampleRate, hz, start), neighbour = (goertzel(x, a.sampleRate, hz - 7, start) + goertzel(x, a.sampleRate, hz + 7, start)) / 2
    if (energy > Math.max(1e-9, programmePower * 0.0001) && energy > neighbour * 16) found.push(h)
  }
  return found
}
export function removeHum(a: AudioData, base: 50 | 60, harmonics = 8, q = 40): number[] {
  const found = detectHumHarmonics(a, base, harmonics)
  for (const h of found) for (const x of a.channels) filterInPlace(x, biquad('notch', a.sampleRate, base * h, q))
  return found
}
