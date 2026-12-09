import { biquad, filterInPlace } from './biquad'
import type { AudioData, RestorationSettings } from './types'
export function equalize(a: AudioData, s: RestorationSettings['eq']): void {
  const filters = [biquad('highpass', a.sampleRate, s.lowCutHz), biquad('lowpass', a.sampleRate, s.highCutHz)]
  if (s.warmthDb) filters.push(biquad('lowShelf', a.sampleRate, 180, Math.SQRT1_2, Math.min(1.5, s.warmthDb)))
  if (s.presenceDb) filters.push(biquad('peak', a.sampleRate, 3000, 0.8, Math.min(1.5, s.presenceDb)))
  for (const x of a.channels) for (const filter of filters) filterInPlace(x, filter)
}
