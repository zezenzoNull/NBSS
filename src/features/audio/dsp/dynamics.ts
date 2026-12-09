import { dbToGain } from './types'
import type { AudioData } from './types'
/** Linked 40 ms RMS detector, 50 ms gain attack, 350 ms release; no makeup gain. */
export function compress(a: AudioData, ratio: number, thresholdDb: number): void {
  const detector = Math.exp(-1 / (0.04 * a.sampleRate)), attack = Math.exp(-1 / (0.05 * a.sampleRate)), release = Math.exp(-1 / (0.35 * a.sampleRate)); let rms = 0, gain = 1
  for (let i = 0; i < a.channels[0].length; i++) {
    let power = 0; for (const x of a.channels) power += x[i] ** 2
    rms = detector * rms + (1 - detector) * power / a.channels.length
    const over = Math.max(0, 10 * Math.log10(Math.max(1e-20, rms)) - thresholdDb), target = dbToGain(-over * (1 - 1 / Math.min(2, Math.max(1, ratio)))), c = target < gain ? attack : release
    gain = c * gain + (1 - c) * target
    for (const x of a.channels) x[i] *= gain
  }
}
