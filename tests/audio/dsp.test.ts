import { describe, expect, it } from 'vitest'
import { FFT } from '../../src/features/audio/dsp/fft'
import { processSTFT } from '../../src/features/audio/dsp/stft'
import { integratedLoudness, kWeighting } from '../../src/features/audio/dsp/loudness'
import { truePeak, resample } from '../../src/features/audio/dsp/resample'
import { removeHum } from '../../src/features/audio/dsp/hum'
import { declick, detectClicks } from '../../src/features/audio/dsp/declick'
import { declip } from '../../src/features/audio/dsp/declip'
import { denoise } from '../../src/features/audio/dsp/denoise'
import { analyze, buildSettings, restore } from '../../src/features/audio/dsp'
import { amplitude, error, rms, seeded, stereo, tone } from './signals'

describe('transforms and meters', () => {
  it('FFT matches a naive DFT and inverts', () => {
    const n = 32, random = seeded(), x = Float64Array.from({ length: n }, () => random() * 2 - 1), f = new FFT(n), { re, im } = f.real(x)
    for (let k = 0; k < n; k++) { let r = 0, v = 0; for (let j = 0; j < n; j++) { r += x[j] * Math.cos(-2 * Math.PI * k * j / n); v += x[j] * Math.sin(-2 * Math.PI * k * j / n) }; expect(re[k]).toBeCloseTo(r, 10); expect(im[k]).toBeCloseTo(v, 10) }
    f.transform(re, im, true); for (let i = 0; i < n; i++) expect(re[i]).toBeCloseTo(x[i], 12)
  })
  it('STFT unity reconstructs below -100 dB, including unaligned boundaries', () => {
    const random = seeded(), x = Float32Array.from({ length: 24587 }, () => random() - 0.5), y = processSTFT(x, 2048, () => {})
    expect(20 * Math.log10(error(x, y) / rms(x))).toBeLessThan(-100)
  })
  for (const rate of [48000, 44100, 96000]) it(`BS.1770 stereo 997 Hz peak -23 dBFS calibration at ${rate} Hz`, () => {
    const a = stereo(tone(rate, 3, 997, 10 ** (-23 / 20)), rate)
    expect(integratedLoudness(a)).toBeCloseTo(-23, rate === 48000 ? 1 : 0)
    expect(Math.abs(integratedLoudness(a) + 23)).toBeLessThan(rate === 48000 ? 0.1 : 0.2)
  })
  it('48 kHz K coefficients match Annex 1, and gating excludes silence', () => {
    const [shelf, hp] = kWeighting(48000)
    expect(shelf.b0).toBeCloseTo(1.53512485958697, 10); expect(hp.a1).toBeCloseTo(-1.99004745483398, 10)
    const clean = stereo(tone(48000, 3)), padded = { sampleRate: 48000, channels: clean.channels.map(x => { const y = new Float32Array(x.length * 3); y.set(x, x.length); return y }) }
    expect(Math.abs(integratedLoudness(clean) - integratedLoudness(padded))).toBeLessThan(0.3)
    expect(integratedLoudness(stereo(new Float32Array(48000)))).toBe(-Infinity)
  })
  it('4x true peak catches an intersample peak', () => {
    const x = Float32Array.from({ length: 4800 }, (_, i) => 0.9 * Math.sin(Math.PI * i / 2 + Math.PI / 4)), samplePeak = Math.max(...x)
    expect(truePeak([x])).toBeGreaterThan(samplePeak * 1.3)
  })
})

describe('restoration signal assertions', () => {
  it('notches hum and detected harmonics by 20 dB without damaging 440 Hz', () => {
    const rate = 44100, x = tone(rate, 4, 440, 0.3)
    for (let i = 0; i < x.length; i++) x[i] += 0.1 * Math.sin(2 * Math.PI * 50 * i / rate) + 0.05 * Math.sin(2 * Math.PI * 100 * i / rate)
    const before = x.slice(), a = stereo(x, rate), harmonics = removeHum(a, 50)
    expect(harmonics).toContain(1); expect(harmonics).toContain(2)
    for (const hz of [50, 100]) expect(20 * Math.log10(amplitude(a.channels[0], rate, hz, rate) / amplitude(before, rate, hz, rate))).toBeLessThan(-20)
    expect(Math.abs(20 * Math.log10(amplitude(x, rate, 440, rate) / 0.3))).toBeLessThan(0.5)
  })
  it('repairs at least 90% of 50 injected clicks with <=2 false positives and 10 dB lower error', () => {
    const rate = 44100, clean = tone(rate, 5, 440, 0.2), x = clean.slice(), locations: number[] = []
    for (let i = 0; i < x.length; i++) clean[i] += 0.1 * Math.sin(2 * Math.PI * 731 * i / rate)
    x.set(clean)
    for (let j = 0; j < 50; j++) { const i = 1000 + j * 4300; locations.push(i); x[i] += j % 2 ? -0.8 : 0.8 }
    const result = declick(x, rate, 0.55), detected = locations.filter(i => result.gaps.some(g => g.start <= i && g.end > i)).length, falsePositives = result.gaps.filter(g => !locations.some(i => g.start <= i && g.end > i)).length
    console.log({ detectedClicks: detected, falsePositives, improvementDb: 20 * Math.log10(error(clean, x) / error(clean, result.audio)) })
    expect(detected).toBeGreaterThanOrEqual(45); expect(falsePositives).toBeLessThanOrEqual(2)
    expect(20 * Math.log10(error(clean, x) / error(clean, result.audio))).toBeGreaterThanOrEqual(10)
  })
  it('preserves clean percussive decaying noise bursts (tabla guard)', () => {
    const rate = 44100, random = seeded(47), x = Float32Array.from({ length: rate * 5 }, (_, i) => {
      const t = (i / rate) % 0.25
      // Short, sharp onset, decaying noisy percussion; no artificial smoothing of the attack.
      return (random() * 2 - 1) * 0.5 * Math.exp(-t / 0.035)
    })
    expect(detectClicks(x, rate, 0.5).length).toBeLessThanOrEqual(2)
  })
  it('does not mark a rich vibrato harmonic stack as clicks or mains hum', () => {
    const rate = 44100, x = Float32Array.from({ length: rate * 5 }, (_, i) => {
      const t = i / rate; let voice = 0
      for (let h = 1; h <= 16; h++) voice += 0.18 / h * Math.sin(2 * Math.PI * (220 * h * t + 0.0007 * h * Math.sin(2 * Math.PI * 4.7 * t)))
      return (0.65 + 0.35 * Math.sin(Math.PI * t / 4) ** 2) * voice + 0.06 * Math.sin(2 * Math.PI * 330 * t) * Math.exp(-(t % 0.25) / 0.04)
    })
    const gaps = detectClicks(x, rate, 0.5); console.log({ cleanHarmonicClickDetections: gaps.length })
    expect(gaps.length).toBeLessThanOrEqual(2); expect(analyze(stereo(x)).hum).toBe(null)
  })
  it('LSAR declipping improves clipped sine error by at least 6 dB', () => {
    const rate = 44100, clean = tone(rate, 2, 997, 0.95), x = Float32Array.from(clean, v => Math.max(-0.7, Math.min(0.7, v))), result = declip(x, rate)
    const improvement = 20 * Math.log10(error(clean, x, 500) / error(clean, result.audio, 500))
    console.log({ declipRepaired: result.repaired, improvementDb: improvement }); expect(result.repaired).toBeGreaterThan(100); expect(improvement).toBeGreaterThanOrEqual(6)
  })
  it('denoises a 15 dB SNR vocal-like stack by >=6 dB with <1 dB harmonic loss', () => {
    const rate = 44100, random = seeded(73), clean = Float32Array.from({ length: rate * 4 }, (_, i) => {
      let v = 0; for (let h = 1; h <= 12; h++) v += 0.13 / h * Math.sin(2 * Math.PI * 220 * h * i / rate); return v
    }), level = rms(clean), x = Float32Array.from(clean, v => v + (random() * 2 - 1) * level * Math.sqrt(3) / 10 ** (15 / 20))
    const out = denoise({ sampleRate: rate, channels: [x] }, { enabled: true, reductionDb: 10, smoothing: 0.85 }).channels[0], skip = 4096
    const improvement = 20 * Math.log10(error(clean, x, skip) / error(clean, out, skip)), harmonicChange = 20 * Math.log10(amplitude(out, rate, 220, skip) / amplitude(clean, rate, 220, skip))
    console.log({ denoiseImprovementDb: improvement, harmonicChangeDb: harmonicChange }); expect(improvement).toBeGreaterThanOrEqual(6); expect(Math.abs(harmonicChange)).toBeLessThan(1)
    expect(out.every(Number.isFinite)).toBe(true)
  })
  it('resampler preserves pitch/level and rejects out-of-band aliases', () => {
    const rate = 48000, x = tone(rate, 1, 997, 0.3), a = resample(stereo(x, rate), 44100)
    expect(a.channels[0].length).toBe(44100); expect(Math.abs(amplitude(a.channels[0], 44100, 997, 1000) - 0.3)).toBeLessThan(0.001)
    const back = resample(a, rate); expect(error(x, back.channels[0], 100)).toBeLessThan(0.0001)
    const hf = resample(stereo(tone(rate, 1, 19000, 0.5), rate), 16000); expect(rms(hf.channels[0].subarray(100, -100))).toBeLessThan(0.001)
  })
  it('chain preserves length, dual mono, finite output, peak ceiling and silence', () => {
    const input = stereo(tone(44100, 2, 997, 0.97)), report = analyze(input), settings = buildSettings('balanced', report)
    const result = restore(input, settings)
    expect(result.audio.channels[0].length).toBe(input.channels[0].length); expect(result.audio.channels[0]).toEqual(result.audio.channels[1]); expect(result.audio.channels[0].every(Number.isFinite)).toBe(true)
    expect(20 * Math.log10(truePeak(result.audio.channels))).toBeLessThanOrEqual(-0.9)
    const silent = stereo(new Float32Array(44100)), silence = restore(silent, buildSettings('balanced', analyze(silent)))
    expect(silence.audio.channels.every(c => c.every(v => v === 0))).toBe(true)
  })
  it('intensity zero bypasses restoration apart from required peak safety', () => {
    const input = stereo(tone(44100, 1, 997, 0.1)), s = buildSettings('balanced', analyze(input), 0), out = restore(input, s)
    expect(out.audio.channels[0]).toEqual(input.channels[0])
  })
})
