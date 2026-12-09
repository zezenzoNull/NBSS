import { describe, expect, it } from 'vitest'
import {
  addOp,
  createProject,
  parseProject,
  serializeProject,
  type EditOp,
  type Project,
  type SourceRef,
} from '../../src/features/studio/project'
import { applyOp, RenderCache } from '../../src/features/studio/render'
import { buildPeaks, peakRange, visiblePeaks } from '../../src/features/studio/peaks'
import {
  processEffect,
  fadeWeight,
  eqCoefficients,
  responseDb,
} from '../../src/features/studio/effects'
import { captureProfile } from '../../src/features/studio/visuals'
import { fftSize } from '../../src/features/audio/dsp/stft'
import { truePeak } from '../../src/features/audio/dsp/resample'
import { integratedLoudness } from '../../src/features/audio/dsp/loudness'
const ref: SourceRef = {
  idbKey: 'source',
  fileName: 'test.wav',
  sampleRate: 8000,
  channels: 1,
  durationSec: 0.001,
  frames: 8,
}
const source = { sampleRate: 8000, channels: [Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7])] }
const values = (op: EditOp) => [...applyOp(source, op).channels[0]]
const sine = (gain = 0.1) => ({
  sampleRate: 48000,
  channels: [
    Float32Array.from(
      { length: 48000 },
      (_, i) => gain * Math.sin((2 * Math.PI * 1000 * i) / 48000)
    ),
  ],
})
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)

describe('sample-accurate edits and history', () => {
  it('cuts/deletes/crops exact content and inserts exact silence', () => {
    expect(values({ type: 'cut', start: 2, end: 5 })).toEqual([0, 1, 5, 6, 7])
    expect(values({ type: 'delete', start: 1, end: 3 })).toEqual([0, 3, 4, 5, 6, 7])
    expect(values({ type: 'crop', start: 2, end: 5 })).toEqual([2, 3, 4])
    expect(values({ type: 'insertSilence', start: 3, frames: 2 })).toEqual([
      0, 1, 2, 0, 0, 3, 4, 5, 6, 7,
    ])
  })
  it('pastes at cursor and replaces a selection exactly', () => {
    const clips = new Map([['clip', { sampleRate: 8000, channels: [Float32Array.from([9, 8])] }]])
    const paste = (start: number, end: number) => [
      ...applyOp(source, { type: 'paste', start, end, clip: { ...ref, idbKey: 'clip' } }, clips)
        .channels[0],
    ]
    expect(paste(2, 2)).toEqual([0, 1, 9, 8, 2, 3, 4, 5, 6, 7])
    expect(paste(2, 5)).toEqual([0, 1, 9, 8, 5, 6, 7])
  })
  it('keeps legacy seam flags sample-exact without changing duration', () => {
    const a = {
      sampleRate: 8000,
      channels: [Float32Array.from({ length: 800 }, (_, i) => (i < 400 ? 0.5 : -0.5))],
    }
    const b = applyOp(a, { type: 'delete', start: 390, end: 410, boundaryFade: true }).channels[0]
    expect(b.length).toBe(780)
    expect(b[389]).toBe(0.5)
    expect(b[390]).toBe(-0.5)
    expect(b[369]).toBe(0.5)
    expect(b[410]).toBe(-0.5)
  })
  it('returns bit-identical undo/redo; branching invalidates snapshots', () => {
    let p = createProject(ref)
    p = addOp(p, { type: 'gain', start: 0, end: 8, db: -6 })
    p = addOp(p, { type: 'reverse', start: 0, end: 8 })
    const cached = new RenderCache(),
      fresh = () => new RenderCache(0).render(source, p)
    const before = cached.render(source, p).channels[0].slice()
    expect(cached.render(source, { ...p, cursor: 0 })).toEqual(source)
    expect(cached.render(source, p).channels[0]).toEqual(before)
    p = addOp({ ...p, cursor: 1 }, { type: 'delete', start: 2, end: 4 })
    expect(cached.render(source, p)).toEqual(fresh())
    expect(p.ops).toHaveLength(2)
  })
  it('snapshot budget/eviction preserves full replay through arbitrary history jumps', () => {
    let p = createProject(ref)
    const c = new RenderCache(100)
    for (let i = 0; i < 12; i++) {
      p = addOp(p, { type: 'gain', start: 0, end: 8, db: -0.1 })
      c.render(source, p)
    }
    for (const cursor of [9, 2, 12, 0, 5, 11])
      expect(c.render(source, { ...p, cursor })).toEqual(
        new RenderCache(0).render(source, { ...p, cursor })
      )
  })
  it('round-trips source refs, noiseprints and operation history', () => {
    const p: Project = {
      ...addOp(createProject(ref), { type: 'gain', start: 1, end: 4, db: 3 }),
      noiseProfile: { power: [0.1, 0.2], sampleRate: 8000 },
    }
    expect(parseProject(serializeProject(p))).toEqual(p)
    expect(() => parseProject('{"version":2}')).toThrow()
  })
})
describe('waveform pyramid', () => {
  it('matches brute-force peaks for every level and arbitrary unaligned viewport bins', () => {
    const pcm = Float32Array.from(
      { length: 170003 },
      (_, i) => Math.sin(i * 0.71) * Math.cos(i * 0.003)
    )
    const levels = buildPeaks(pcm)
    expect(levels.at(-1)!.block).toBe(65536)
    for (const level of levels)
      for (let i = 0; i < level.min.length; i++) {
        const chunk = pcm.subarray(i * level.block, (i + 1) * level.block)
        let min = Infinity,
          max = -Infinity
        for (const v of chunk) {
          min = Math.min(min, v)
          max = Math.max(max, v)
        }
        expect(level.min[i]).toBe(min)
        expect(level.max[i]).toBe(max)
      }
    for (const [start, end] of [
      [3, 10000],
      [999, 170003],
      [89, 90],
    ]) {
      let min = Infinity,
        max = -Infinity
      for (const v of pcm.subarray(start, end)) {
        min = Math.min(min, v)
        max = Math.max(max, v)
      }
      expect(peakRange(levels, start, end)).toEqual([min, max])
    }
    expect(visiblePeaks(levels, 0, pcm.length, 1366)).toHaveLength(2732)
  })
})
describe('processes', () => {
  it('uses linear, logarithmic and S fades with correct endpoints', () => {
    const a = { sampleRate: 8000, channels: [new Float32Array(101).fill(1)] }
    for (const shape of ['linear', 'log', 's'] as const) {
      const x = processEffect(a, { type: 'fade', start: 0, end: 101, shape, direction: 'in' })
        .channels[0]
      expect(x[0]).toBe(0)
      expect(x[100]).toBe(1)
      expect(x[50]).toBeCloseTo(fadeWeight(0.5, shape), 6)
      expect(x.every((v, i) => i === 0 || v >= x[i - 1])).toBe(true)
    }
  })
  it('gain and peak normalize meet 0.05 dB tolerance', () => {
    const a = sine()
    const gain = processEffect(a, { type: 'gain', start: 0, end: 48000, db: 6 })
    expect(
      Math.abs(20 * Math.log10(peak(gain.channels[0]) / peak(a.channels[0])) - 6)
    ).toBeLessThan(0.05)
    const n = processEffect(a, {
      type: 'normalize',
      start: 0,
      end: 48000,
      mode: 'peak',
      target: -1,
    })
    expect(Math.abs(20 * Math.log10(peak(n.channels[0])) + 1)).toBeLessThan(0.05)
    const loudness = processEffect(a, {
      type: 'normalize',
      start: 0,
      end: 48000,
      mode: 'lufs',
      target: -16,
    })
    expect(Math.abs(integratedLoudness(loudness) + 16)).toBeLessThan(0.05)
  })
  it('peaking EQ meets the setting at band centre; high shelf has correct asymptotes', () => {
    for (const db of [-12, -3, 6, 15])
      expect(
        Math.abs(
          responseDb(eqCoefficients({ type: 'peak', hz: 1000, db, q: 1 }, 48000), 1000, 48000) - db
        )
      ).toBeLessThan(0.3)
    const shelf = eqCoefficients({ type: 'highShelf', hz: 2000, db: 6, q: 0.707 }, 48000)
    expect(Math.abs(responseDb(shelf, 20, 48000))).toBeLessThan(0.01)
    expect(Math.abs(responseDb(shelf, 20000, 48000) - 6)).toBeLessThan(0.05)
  })
  it('actually filters selected PCM with the expected EQ centre gain', () => {
    const a = sine(),
      b = processEffect(a, {
        type: 'eq',
        start: 0,
        end: 48000,
        bands: [{ type: 'peak', hz: 1000, db: 6, q: 1 }],
        highpass: 0,
        lowpass: 0,
      })
    const energy = (x: Float32Array) => x.subarray(4800).reduce((s, v) => s + v * v, 0)
    expect(
      Math.abs(10 * Math.log10(energy(b.channels[0]) / energy(a.channels[0])) - 6)
    ).toBeLessThan(0.3)
  })
  it('captures the exact engine noiseprint shape; rejects empty edits and unsafe silence', () => {
    expect(captureProfile(sine())).toHaveLength(fftSize(48000) / 2 + 1)
    expect(() => applyOp(source, { type: 'gain', start: 2, end: 2, db: 1 })).toThrow()
    expect(() => applyOp(source, { type: 'insertSilence', start: 0, frames: Infinity })).toThrow()
  })
  it('channel conversion, DC removal, reverse, compression and limiting process real audio', () => {
    const a = sine(0.8),
      stereo = { ...a, channels: [a.channels[0], Float32Array.from(a.channels[0], (v) => v * 0.5)] }
    const swap = processEffect(stereo, {
      type: 'channelOp',
      start: 0,
      end: 48000,
      action: 'swap',
      value: 0,
    })
    expect(swap.channels[0]).toEqual(stereo.channels[1])
    const mono = processEffect(stereo, {
      type: 'channelOp',
      start: 0,
      end: 48000,
      action: 'monoMix',
      value: 0,
    })
    expect(mono.channels).toHaveLength(1)
    expect(peak(mono.channels[0])).toBeCloseTo(0.6, 5)
    const compressed = processEffect(a, {
      type: 'compress',
      start: 0,
      end: 48000,
      threshold: -18,
      ratio: 4,
      attack: 1,
      release: 100,
      makeup: 0,
      knee: 6,
    })
    expect(peak(compressed.channels[0].subarray(4800))).toBeLessThan(0.4)
    const limited = processEffect(sine(1.5), { type: 'limit', start: 0, end: 48000, ceiling: -1 })
    expect(20 * Math.log10(truePeak(limited.channels))).toBeLessThanOrEqual(-0.99)
    expect(values({ type: 'reverse', start: 1, end: 4 })).toEqual([0, 3, 2, 1, 4, 5, 6, 7])
    const dc = processEffect(
      { sampleRate: 8000, channels: [new Float32Array(1000).fill(0.2)] },
      { type: 'dc', start: 0, end: 1000 }
    )
    expect(peak(dc.channels[0])).toBeLessThan(1e-6)
  })
})
