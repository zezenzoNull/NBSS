import { expect, it } from 'vitest'
import { analyze, buildSettings, restore } from '../../src/features/audio/dsp'
import { seeded, stereo } from './signals'
it('60 s stereo full Balanced restoration stays below the 120 s five-minute budget', () => {
  const rate = 44100, random = seeded(57), x = Float32Array.from({ length: rate * 60 }, (_, i) => 0.18 * Math.sin(2 * Math.PI * 220 * i / rate) + 0.08 * Math.sin(2 * Math.PI * 660 * i / rate) + 0.015 * Math.sin(2 * Math.PI * 50 * i / rate) + 0.015 * (random() * 2 - 1))
  for (let i = rate; i < x.length; i += rate) x[i] += 0.7
  const a = stereo(x, rate), startedAnalysis = performance.now(), report = analyze(a), settings = buildSettings('balanced', report), analysisSec = (performance.now() - startedAnalysis) / 1000
  settings.dc.enabled = true; settings.hum.enabled = true; settings.declick.enabled = true; settings.denoise.enabled = true; settings.denoise.reductionDb = 10; settings.dynamics.enabled = true
  const start = performance.now(), result = restore(a, settings), elapsedSec = (performance.now() - start) / 1000, extrapolatedFiveMinutes = elapsedSec * 5
  console.log(JSON.stringify({ analysisSec, restore60Sec: elapsedSec, extrapolatedFiveMinutes, stages: result.log }, null, 2))
  expect(result.audio.channels[0].length).toBe(x.length); expect(extrapolatedFiveMinutes).toBeLessThan(120)
}, 120000)
