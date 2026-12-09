import { dbToGain } from './types'
import type { AudioData } from './types'
export function stereoStats(a: AudioData): { correlation: number; balanceDb: number } {
  if (a.channels.length === 1) return { correlation: 1, balanceDb: 0 }
  const [l, r] = a.channels; let ll = 0, rr = 0, lr = 0, lm = 0, rm = 0
  for (let i = 0; i < l.length; i++) { ll += l[i] ** 2; rr += r[i] ** 2; lr += l[i] * r[i]; lm += l[i]; rm += r[i] }
  const covariance = lr - lm * rm / l.length, varianceL = Math.max(0, ll - lm ** 2 / l.length), varianceR = Math.max(0, rr - rm ** 2 / l.length)
  return { correlation: varianceL + varianceR < 1e-20 ? 1 : covariance / Math.max(1e-20, Math.sqrt(varianceL * varianceR)), balanceDb: ll + rr < 1e-20 ? 0 : 10 * Math.log10(Math.max(1e-20, ll) / Math.max(1e-20, rr)) }
}
export function correctStereo(a: AudioData, balance: boolean, fold: boolean): void {
  if (a.channels.length !== 2) return
  const b = stereoStats(a).balanceDb
  if (balance && Math.abs(b) > 1) { const index = b > 0 ? 0 : 1, gain = dbToGain(-Math.min(12, Math.abs(b))); for (let i = 0; i < a.channels[index].length; i++) a.channels[index][i] *= gain }
  if (fold) { const [l, r] = a.channels; for (let i = 0; i < l.length; i++) l[i] = (l[i] + r[i]) / 2; r.set(l) }
}
