import { describe, expect, it } from 'vitest'
import { timeStretch, pitchShift } from '../../src/features/audio/dsp/wsola'
import { spectralAttenuate, spectralRepair } from '../../src/features/audio/dsp/spectralEdit'
import { denoiseWithTiming, repairClicks } from '../../src/features/audio/dsp/studioControls'
import { captureProfile } from '../../src/features/studio/visuals'
const rate = 48000
const tone = (hz: number, n = rate * 2) =>
  Float32Array.from({ length: n }, (_, i) => 0.2 * Math.sin((2 * Math.PI * hz * i) / rate))
function frequency(x: Float32Array) {
  const start = Math.round(rate * 0.2),
    end = x.length - start
  let crossings = 0
  for (let i = start; i < end; i++) if (x[i] <= 0 && x[i + 1] > 0) crossings++
  return crossings / ((end - start) / rate)
}
function amplitude(x: Float32Array, hz: number, start: number, end: number) {
  let re = 0,
    im = 0
  for (let i = start; i < end; i++) {
    re += x[i] * Math.cos((2 * Math.PI * hz * i) / rate)
    im += x[i] * Math.sin((2 * Math.PI * hz * i) / rate)
  }
  return (2 * Math.hypot(re, im)) / (end - start)
}
describe('Studio WSOLA', () => {
  it('stretches a 1 kHz sine to 150% with pitch within 2 Hz and duration within 1%', () => {
    const x = timeStretch({ sampleRate: rate, channels: [tone(1000)] }, 1.5).channels[0]
    expect(Math.abs(x.length / (rate * 3) - 1)).toBeLessThan(0.01)
    expect(Math.abs(frequency(x) - 1000)).toBeLessThan(2)
  })
  it('shifts +12 semitones to 2 kHz within 1% while preserving exact duration', () => {
    const x = pitchShift({ sampleRate: rate, channels: [tone(1000)] }, 12).channels[0]
    expect(x.length).toBe(rate * 2)
    expect(Math.abs(frequency(x) / 2000 - 1)).toBeLessThan(0.01)
  })
  it('links stereo grains and handles silence without NaN', () => {
    const a = tone(440),
      b = timeStretch({ sampleRate: rate, channels: [a, a.slice()] }, 0.5)
    expect(b.channels[0]).toEqual(b.channels[1])
    expect(
      timeStretch({ sampleRate: rate, channels: [new Float32Array(1000)] }, 2).channels[0].every(
        (v) => v === 0
      )
    ).toBe(true)
  })
})
describe('Studio spectral edits', () => {
  it('attenuates 3 kHz inside a rectangle by ≥15 dB, preserving 500 Hz outside within 0.5 dB', () => {
    const low = tone(500),
      high = tone(3000),
      input = Float32Array.from(low, (v, i) => v + high[i])
    const x = spectralAttenuate(
      { sampleRate: rate, channels: [input] },
      { start: rate / 2, end: rate * 1.5, lowHz: 2500, highHz: 3500, fftSize: 2048 },
      -24
    ).channels[0]
    const start = rate * 0.7,
      end = rate * 1.3
    expect(
      20 * Math.log10(amplitude(x, 3000, start, end) / amplitude(input, 3000, start, end))
    ).toBeLessThanOrEqual(-15)
    expect(
      Math.abs(20 * Math.log10(amplitude(x, 500, start, end) / amplitude(input, 500, start, end)))
    ).toBeLessThan(0.5)
    expect(Math.abs(20 * Math.log10(amplitude(x, 3000, rate / 10, rate * 0.3) / 0.2))).toBeLessThan(
      0.05
    )
  })
  it('repairs a short broadband burst by ≥10 dB and preserves a tone outside the frequency rectangle', () => {
    const clean = tone(500),
      input = clean.slice(),
      start = rate,
      end = rate + 1440
    let seed = 31
    for (let i = start; i < end; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      input[i] += (seed / 2147483648) * 0.8
    }
    const x = spectralRepair(
      { sampleRate: rate, channels: [input] },
      { start, end, lowHz: 0, highHz: rate / 2, fftSize: 2048 }
    ).channels[0]
    let before = 0,
      after = 0
    for (let i = start; i < end; i++) {
      before += (input[i] - clean[i]) ** 2
      after += (x[i] - clean[i]) ** 2
    }
    expect(10 * Math.log10(after / before)).toBeLessThanOrEqual(-10)
    expect(Math.abs(20 * Math.log10(amplitude(x, 500, 10000, 20000) / 0.2))).toBeLessThan(0.5)
    const highOnly = spectralRepair(
      { sampleRate: rate, channels: [input] },
      { start, end, lowHz: 2000, highHz: rate / 2, fftSize: 2048 }
    ).channels[0]
    expect(
      Math.abs(
        20 * Math.log10(amplitude(highOnly, 500, start, end) / amplitude(input, 500, start, end))
      )
    ).toBeLessThan(0.5)
  })
})
describe('Studio restoration controls', () => {
  it('uses the noiseprint and independently adjustable temporal attack', () => {
    let seed = 43
    const noise = Float32Array.from({ length: rate }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      return (seed / 2147483648) * 0.1
    })
    const a = { sampleRate: rate, channels: [noise] }
    const settings = {
      enabled: true,
      reductionDb: 12,
      smoothing: 0.5,
      profile: Float32Array.from(captureProfile(a)),
    }
    const fast = denoiseWithTiming(a, settings, 1, 100).channels[0]
    const slow = denoiseWithTiming(a, settings, 500, 100).channels[0]
    const energy = (c: Float32Array) => c.subarray(0, 12000).reduce((s, v) => s + v * v, 0)
    expect(energy(fast)).toBeLessThan(energy(slow) * 0.8)
    expect(fast.every(Number.isFinite)).toBe(true)
  })
  it('repairs an isolated impulse with a maximum-width control and optional crackle pass', () => {
    const clean = tone(440),
      noisy = clean.slice()
    noisy[24000] += 0.8
    const repaired = repairClicks(noisy, rate, 0.8, 2.5, 0.5)
    expect(Math.abs(repaired[24000] - clean[24000])).toBeLessThan(0.08)
    expect(repaired.length).toBe(noisy.length)
  })
})
