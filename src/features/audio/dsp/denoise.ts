import { processSTFT } from './stft'
import { spectralSummary } from './spectra'
import { clamp, dbToGain } from './types'
import type { AudioData, ProcessingControl, RestorationSettings } from './types'
export function denoise(a: AudioData, s: RestorationSettings['denoise'], preset: RestorationSettings['preset'] = 'balanced', control?: ProcessingControl): AudioData {
  const summary = spectralSummary(a, control), n = summary.size, bins = n / 2 + 1, noise = s.profile ?? summary.noise
  if (noise.length !== bins || noise.some(v => !Number.isFinite(v) || v < 0)) throw new Error(`Noise profile must contain ${bins} non-negative FFT-bin powers.`)
  const floor = dbToGain(-clamp(s.reductionDb, 0, preset === 'gentle' ? 6 : preset === 'balanced' ? 10 : 16)), smoothing = clamp(s.smoothing, 0, 0.99)
  const tonal = new Uint8Array(bins)
  for (let k = 4; k < bins - 4; k++) {
    const p = summary.average[k], background = (summary.average[k - 4] + summary.average[k + 4]) * 0.5
    if (p > background * 8 && p >= summary.average[k - 1] && p > summary.average[k + 1]) for (let j = k - 2; j <= k + 2; j++) tonal[j] = 1
  }
  return { sampleRate: a.sampleRate, channels: a.channels.map(x => {
    const prevGain = new Float64Array(bins).fill(1), prevPower = new Float64Array(bins), gains = new Float64Array(bins)
    return processSTFT(x, n, (re, im) => {
      for (let k = 0; k < bins; k++) {
        const hz = k * a.sampleRate / n, power = re[k] ** 2 + im[k] ** 2, np = Math.max(1e-20, noise[k]) * (hz > 6000 ? 1.15 : 1)
        const posterior = power / np, prior = 0.94 * prevGain[k] ** 2 * prevPower[k] / np + 0.06 * Math.max(0, posterior - 1)
        let gain = prior / (1 + prior)
        // Protect stable harmonics even if the automatic profile includes music.
        let neighbour = 0, count = 0
        for (let j = Math.max(0, k - 5); j <= Math.min(bins - 1, k + 5); j++) if (Math.abs(j - k) > 2) { neighbour += re[j] ** 2 + im[j] ** 2; count++ }
        if (tonal[k] || (power > 12 * neighbour / Math.max(1, count) && posterior > 4)) gain = Math.max(gain, 0.995)
        const protectedFloor = hz >= 150 && hz <= 5000 && preset !== 'strong' ? Math.max(floor, dbToGain(-s.reductionDb * 0.78)) : floor
        const target = Math.max(protectedFloor, gain), alpha = target < prevGain[k] ? 0.55 * smoothing : Math.max(0.7, smoothing)
        gains[k] = alpha * prevGain[k] + (1 - alpha) * target; prevPower[k] = power
      }
      for (let k = 0; k < bins; k++) {
        const smooth = 0.2 * gains[Math.max(0, k - 1)] + 0.6 * gains[k] + 0.2 * gains[Math.min(bins - 1, k + 1)]
        // A harmonic bin's high gain should not be pulled down by adjacent noise bins.
        const gain = gains[k] > 0.95 ? gains[k] : smooth; prevGain[k] = gain; re[k] *= gain; im[k] *= gain
        if (k > 0 && k < n / 2) { re[n - k] *= gain; im[n - k] *= gain }
      }
    }, control)
  }) }
}
