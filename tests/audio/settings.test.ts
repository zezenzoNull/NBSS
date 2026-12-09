import { expect, it } from 'vitest'
import { analyze, buildSettings, restore } from '../../src/features/audio/dsp'
import { silenceBounds, trimSilence } from '../../src/features/audio/dsp/silence'
import { correctStereo } from '../../src/features/audio/dsp/stereo'
import { denoise } from '../../src/features/audio/dsp/denoise'
import { clippedRuns } from '../../src/features/audio/dsp/declip'
import { stereo, tone } from './signals'
it('adapts settings to evidence and keeps synthesis/trim off in all presets', () => {
  const a = stereo(tone(44100, 1)), report = analyze(a)
  for (const preset of ['gentle', 'balanced', 'strong'] as const) {
    const s = buildSettings(preset, { ...report, hum: null, clippedRatio: 0, clicksPerMinute: 0, snrEstimateDb: 70 })
    expect(s.hum.enabled).toBe(false); expect(s.declip.enabled).toBe(false); expect(s.declick.enabled).toBe(false); expect(s.denoise.enabled).toBe(false); expect(s.bandwidthExtension.enabled).toBe(false); expect(s.trimSilence.enabled).toBe(false)
    expect(s.dynamics.ratio).toBeLessThanOrEqual(preset === 'strong' ? 2 : 1.5)
  }
  const s = buildSettings('balanced', { ...report, hum: { baseHz: 60, strengthDb: 20 }, clippedRatio: 0.05, clicksPerMinute: 40, snrEstimateDb: 10 }, 1)
  expect(s.hum.enabled && s.declick.enabled && s.declip.enabled && s.denoise.enabled).toBe(true); expect(s.hum.baseHz).toBe(60); expect(s.denoise.reductionDb).toBeLessThanOrEqual(10)
})
it('trims padding, retains keepSec, fades boundaries, and leaves silent duration intact', () => {
  const x = new Float32Array(44100 * 3); x.set(tone(44100, 1), 44100); const a = stereo(x), bounds = silenceBounds(a)
  expect(bounds.start / 44100).toBeCloseTo(1, 2)
  const r = trimSilence(a, -55, 0.1); expect(r.removedStartSec).toBeCloseTo(0.9, 2); expect(r.audio.channels[0].length / 44100).toBeCloseTo(1.2, 2)
  expect(r.audio.channels[0][0]).toBe(0); expect(r.audio.channels[0].at(-1)).toBe(0)
  const silent = stereo(new Float32Array(44100)); expect(trimSilence(silent, -55, 0).audio.channels[0].length).toBe(44100)
})
it('stereo correction attenuates imbalance and folds identical mono without phase damage', () => {
  const l = tone(44100, 1), r = Float32Array.from(l, v => v * 0.5), a = { sampleRate: 44100, channels: [l, r] }
  correctStereo(a, true, true); expect(a.channels[0]).toEqual(a.channels[1]); expect(Math.max(...a.channels[0].subarray(0, 1000))).toBeLessThanOrEqual(0.101)
})
it('rejects incompatible custom noise profiles and nonfinite samples', () => {
  expect(() => denoise(stereo(tone(44100, 1)), { enabled: true, reductionDb: 6, smoothing: 0.8, profile: new Float32Array(5) })).toThrow('Noise profile')
  expect(() => analyze({ sampleRate: 44100, channels: [Float32Array.of(NaN)] })).toThrow('invalid audio')
})
it('leaves long clipped runs unreconstructed and exposes cancellation checkpoints', () => {
  const x = tone(44100, 1); x.fill(0.7, 10000, 12000); expect(clippedRuns(x).some(g => g.end - g.start === 2000)).toBe(true)
  const a = stereo(x), s = buildSettings('balanced', analyze(a)); s.declip.enabled = true
  const r = restore(a, s); expect(r.warnings.some(w => w.includes('long or boundary'))).toBe(true)
  let checks = 0
  expect(() => restore(a, s, undefined, { checkpoint: () => { if (++checks > 3) throw new Error('Cancelled') } })).toThrow('Cancelled')
})
