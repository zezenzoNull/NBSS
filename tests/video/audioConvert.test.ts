import { describe, expect, it } from 'vitest'
import { audioChunkRange, mixStereo, resampleStereo, silence } from '../../src/features/video/engine/audioConvert'
describe('48 kHz stereo conversion', () => {
  it('keeps a 44.1 kHz sine within 1 Hz and 0.5 dB after resampling', () => {
    const source = Float32Array.from({ length: 44_100 }, (_, i) => 0.7 * Math.sin(2 * Math.PI * 997 * i / 44_100))
    const out = resampleStereo([source], 44_100)
    const left = out.subarray(0, 48_000)
    let crossings = 0, energy = 0
    for (let i = 1; i < left.length; i++) { if (left[i - 1] <= 0 && left[i] > 0) crossings++; energy += left[i] ** 2 }
    expect(Math.abs(crossings - 997)).toBeLessThanOrEqual(1)
    const gainDb = 20 * Math.log10(Math.sqrt(energy / left.length) / (0.7 / Math.SQRT2))
    expect(Math.abs(gainDb)).toBeLessThan(0.5)
    expect(out.subarray(48_000)).toEqual(left)
  })
  it('keeps stereo channels separate', () => {
    const result = resampleStereo([new Float32Array([0, 1]), new Float32Array([1, 0])], 48_000)
    expect([...result]).toEqual([0, 1, 1, 0])
  })
  it('routes 5.1 center and LFE to both sides; surrounds to their own side', () => {
    const channels = Array.from({ length: 6 }, () => new Float32Array(4))
    channels[2][0] = 1; channels[3][1] = 1; channels[4][2] = 1; channels[5][3] = 1
    const [l, r] = mixStereo(channels)
    expect(l[0]).toBeCloseTo(r[0]); expect(l[0]).toBeGreaterThan(l[1])
    expect(l[2]).toBeGreaterThan(0); expect(r[2]).toBe(0)
    expect(l[3]).toBe(0); expect(r[3]).toBeGreaterThan(0)
    const full = mixStereo(Array.from({ length: 6 }, () => new Float32Array([1])))
    expect(full[0][0]).toBeCloseTo(1); expect(full[1][0]).toBeCloseTo(1)
  })
  it('generates exact stereo silence padding', () => {
    expect(silence(4800)).toHaveLength(9600)
    expect(silence(4800).every(n => n === 0)).toBe(true)
    expect(resampleStereo([], 48_000, 48_000, 10)).toEqual(silence(10))
  })
  it('clips negative/overlapping packets to the trim and uses absolute rounding', () => {
    expect(audioChunkRange(0.9, 0.2, 1, 48_000)).toEqual({ start: 0, end: 4800 })
    expect(audioChunkRange(1.9, 0.2, 1, 48_000)).toEqual({ start: 43200, end: 48000 })
    for (let i = 0; i < 100; i++) {
      const a = audioChunkRange(i * 1024 / 44_100, 1024 / 44_100, 0, 10_000_000)
      const b = audioChunkRange((i + 1) * 1024 / 44_100, 1024 / 44_100, 0, 10_000_000)
      expect(a.end).toBe(b.start)
    }
  })
})
