import { expect, it } from 'vitest'
import { encodeWav, parseWav } from '../../src/features/audio/io/wav'
import { error, seeded, stereo, tone } from './signals'
for (const depth of [16, 24, 32] as const) it(`WAV ${depth} bit round trip is within quantisation tolerance`, () => {
  const a = stereo(tone(44100, 0.1, 997, 0.8)), encoded = encodeWav(a, depth, seeded()), b = parseWav(encoded)
  expect(b.sampleRate).toBe(44100); expect(b.channels.length).toBe(2); expect(b.channels[0].length).toBe(a.channels[0].length)
  expect(error(a.channels[0], b.channels[0])).toBeLessThan(depth === 16 ? 0.00003 : depth === 24 ? 1e-7 : 1e-12)
})
it('TPDF dither removes deterministic 16-bit quantisation at sub-LSB input', () => {
  const x = new Float32Array(10000).fill(0.2 / 32768), y = parseWav(encodeWav({ sampleRate: 44100, channels: [x] }, 16, seeded())).channels[0]
  expect(new Set(y).size).toBeGreaterThan(1); const mean = y.reduce((s, v) => s + v, 0) / y.length; expect(Math.abs(mean - x[0])).toBeLessThan(0.03 / 32768)
})
it('corrupt, truncated and NaN WAVs fail with useful errors', () => {
  expect(() => parseWav(new Uint8Array(100))).toThrow(/valid WAV/)
  const bytes = encodeWav(stereo(tone(44100, 0.1)), 32)
  expect(() => parseWav(bytes.subarray(0, -10))).toThrow(/truncated/)
  new DataView(bytes.buffer).setFloat32(44, NaN, true); expect(() => parseWav(bytes)).toThrow(/invalid samples/)
})
