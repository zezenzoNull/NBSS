import { coefficients, filterInPlace } from './biquad'
import { dbToGain } from './types'
import type { AudioData } from './types'
/** BS.1770 K weighting: BLT of the shelf and RLB analog prototypes, prewarped at fs. */
export function kWeighting(sampleRate: number) {
  const k = Math.tan(Math.PI * 1681.974450955533 / sampleRate), q = 0.7071752369554196, vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416
  const shelf = coefficients(vh + vb * k / q + k * k, 2 * (k * k - vh), vh - vb * k / q + k * k, 1 + k / q + k * k, 2 * (k * k - 1), 1 - k / q + k * k)
  const h = Math.tan(Math.PI * 38.13547087602444 / sampleRate), hq = 0.5003270373238773, d = 1 + h / hq + h * h
  // RLB numerator deliberately remains [1,-2,1], as in Annex 1 (not an RBJ HPF).
  const rlb = { b0: 1, b1: -2, b2: 1, a1: 2 * (h * h - 1) / d, a2: (1 - h / hq + h * h) / d }
  return [shelf, rlb]
}
export function integratedLoudness(a: AudioData): number {
  const size = Math.round(0.4 * a.sampleRate), hop = Math.round(0.1 * a.sampleRate), length = a.channels[0].length
  const count = Math.max(1, Math.floor((length - size) / hop) + 1), energies = new Float64Array(count)
  for (const channel of a.channels) {
    const x = Float64Array.from(channel)
    for (const b of kWeighting(a.sampleRate)) filterInPlace(x, b)
    let sum = 0
    for (let i = 0; i < Math.min(size, length); i++) sum += x[i] * x[i]
    energies[0] += sum / Math.min(size, length)
    for (let b = 1; b < count; b++) {
      const start = (b - 1) * hop
      for (let i = 0; i < hop; i++) { sum -= x[start + i] ** 2; sum += x[start + size + i] ** 2 }
      energies[b] += Math.max(0, sum / size)
    }
  }
  const absolute = 10 ** ((-70 + 0.691) / 10)
  let sum = 0, countAbs = 0
  for (const e of energies) if (e >= absolute) { sum += e; countAbs++ }
  if (!countAbs) return -Infinity
  const gate = Math.max(absolute, sum / countAbs * 0.1)
  sum = 0; countAbs = 0
  for (const e of energies) if (e >= gate) { sum += e; countAbs++ }
  return countAbs ? -0.691 + 10 * Math.log10(sum / countAbs) : -Infinity
}
export function normalizeLoudness(a: AudioData, target: number): number {
  const current = integratedLoudness(a), gainDb = Number.isFinite(current) ? Math.min(30, target - current) : 0, gain = dbToGain(gainDb)
  for (const x of a.channels) for (let i = 0; i < x.length; i++) x[i] *= gain
  return gainDb
}
