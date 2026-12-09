import { truePeak } from './resample'
import { dbToGain, gainToDb } from './types'
import type { AudioData, ProcessingControl } from './types'
/** Linked 5 ms lookahead with a 1 ms smoothed attack; sample-index preserving. */
export function limitTruePeak(a: AudioData, ceilingDb = -1, control?: ProcessingControl): number {
  const ceiling = dbToGain(Math.min(-0.1, ceilingDb)), n = a.channels[0].length, look = Math.ceil(a.sampleRate * 0.005), attack = Math.exp(-1 / (a.sampleRate * 0.001)), release = Math.exp(-1 / (a.sampleRate * 0.12)), queue = new Int32Array(n), peaks = new Float32Array(n)
  for (let i = 0; i < n; i++) for (const x of a.channels) peaks[i] = Math.max(peaks[i], Math.abs(x[i]))
  let head = 0, tail = 0, next = 0, gain = 1
  for (let i = 0; i < n; i++) {
    if ((i & 32767) === 0) control?.checkpoint?.()
    while (next < Math.min(n, i + look + 1)) { while (tail > head && peaks[queue[tail - 1]] <= peaks[next]) tail--; queue[tail++] = next++ }
    while (head < tail && queue[head] < i) head++
    const target = Math.min(1, ceiling * 0.98 / Math.max(1e-20, peaks[queue[head]])), c = target < gain ? attack : release
    gain = c * gain + (1 - c) * target
    // Safety on a sudden peak at the beginning, before the attack can settle.
    const safe = Math.min(gain, ceiling * 0.98 / Math.max(1e-20, peaks[i]))
    for (const x of a.channels) x[i] *= safe
  }
  // FIR verification catches intersample overshoots caused by gain modulation.
  const measured = truePeak(a.channels, control), correction = Math.min(1, ceiling / Math.max(ceiling, measured))
  if (correction < 1) for (const x of a.channels) for (let i = 0; i < n; i++) x[i] *= correction
  return gainToDb(correction)
}
