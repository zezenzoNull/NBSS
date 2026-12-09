import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseWav, wavFormat, encodeWav } from '../../src/features/audio/io/wav'
import { applyOp } from '../../src/features/studio/render'
import { audioSlice, addOp, createProject, type SourceRef } from '../../src/features/studio/project'
import { processEffect } from '../../src/features/studio/effects'
import { audibleRange, dehiss, detectMains, loudnessTrace, nextProblem, repairShort, statistics } from '../../src/features/audio/dsp/studioTools'
import { goertzel } from '../../src/features/audio/dsp/hum'
import { clippedRuns } from '../../src/features/audio/dsp/declip'
import { integratedLoudness } from '../../src/features/audio/dsp/loudness'
import { parseTime } from '../../src/features/studio/TimeField'

const fixture = (name: string) => parseWav(readFileSync(resolve(`test-fixtures/generated/audio/${name}.wav`)))
beforeAll(() => {
  if (!existsSync(resolve('test-fixtures/generated/audio/clean.wav'))) execFileSync(process.execPath, ['scripts/gen-audio-fixtures.mjs'])
})
const error = (a: Float32Array, b: Float32Array) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length
const reference: SourceRef = { idbKey: 'source', sampleRate: 44100, channels: 2, frames: 10000, durationSec: 10000 / 44100, fileName: 'test.wav' }

describe('review regression coverage', () => {
  it('Cut then Paste restores every stereo sample, including a 20-sample clip', () => {
    const clean = fixture('clean')
    const a = { ...clean, channels: [clean.channels[0], Float32Array.from(clean.channels[0], (x) => -x)] }
    for (const [start, end] of [[8820, 13230], [22050, 22070]]) {
      const clip = audioSlice(a, start, end), ref = { ...reference, idbKey: 'clip' }
      const cut = applyOp(a, { type: 'cut', start, end, boundaryFade: true })
      const restored = applyOp(cut, { type: 'paste', start, end: start, clip: ref, boundaryFade: true }, new Map([['clip', clip]]))
      expect(restored).toEqual(a)
      expect(applyOp(a, { type: 'delete', start, end }).channels[0]).toEqual(cut.channels[0])
      const silence = applyOp(a, { type: 'insertSilence', start, frames: 100, boundaryFade: true })
      for (let c = 0; c < 2; c++) {
        expect(silence.channels[c].slice(0, start)).toEqual(a.channels[c].slice(0, start))
        expect(silence.channels[c].slice(start, start + 100)).toEqual(new Float32Array(100))
        expect(silence.channels[c].slice(start + 100)).toEqual(a.channels[c].slice(start))
      }
    }
  })
  it('records the pre-edit selection for Undo and branches its selection history', () => {
    const p = { ...createProject(reference), selection: { start: 30, end: 70 } }
    const edited = addOp(p, { type: 'crop', start: 30, end: 70 })
    expect(edited.selectionHistory?.[0].before).toEqual(p.selection)
    expect(addOp({ ...edited, cursor: 0 }, { type: 'gain', start: 0, end: 100, db: -3 }).selectionHistory).toHaveLength(1)
  })
  it('accepts clock time or seconds and rejects malformed times', () => {
    expect(parseTime('01:02:03.456')).toBeCloseTo(3723.456)
    expect(parseTime('02:03.456')).toBeCloseTo(123.456)
    expect(parseTime('0.8')).toBe(0.8)
    for (const text of ['', '-1', '00:70', 'Infinity', '1e2']) expect(parseTime(text)).toBeUndefined()
  })
  it('reads original integer/float bit depth through padded RIFF chunks', () => {
    const a = fixture('clean')
    for (const depth of [16, 24, 32] as const) {
      const bytes = encodeWav(a, depth)
      expect(wavFormat(bytes)).toEqual({ bitDepth: depth, float: depth === 32 })
      const padded = new Uint8Array(bytes.length + 10)
      padded.set(bytes.subarray(0, 12)); padded.set([74, 85, 78, 75, 1, 0, 0, 0, 0, 0], 12); padded.set(bytes.subarray(12), 22)
      expect(wavFormat(padded)).toEqual({ bitDepth: depth, float: depth === 32 })
    }
  })
})

describe('Restoration Pro on generated WAV fixtures', () => {
  it('auto-detects mains and reduces hum without touching a clean fixture', () => {
    const noisy = fixture('hissy-old'), clean = fixture('clean')
    expect(detectMains(noisy)).toBe(50)
    const wet = processEffect(noisy, { type: 'dehum', start: 0, end: noisy.channels[0].length, base: 0, harmonics: 6, q: 40 })
    expect(goertzel(wet.channels[0], wet.sampleRate, 50)).toBeLessThan(goertzel(noisy.channels[0], noisy.sampleRate, 50) * 0.1)
    const preserved = processEffect(clean, { type: 'dehum', start: 0, end: clean.channels[0].length, base: 0, harmonics: 6, q: 40 })
    expect(error(clean.channels[0], preserved.channels[0])).toBeLessThan(1e-6)
  })
  it('reduces broadband hiss conservatively and preserves clean programme level', () => {
    const a = fixture('hissy-old'), clean = fixture('clean'), wet = dehiss(a, 3), dry = statistics(a)[0], stats = statistics(wet)[0]
    expect(stats.rms).toBeLessThan(dry.rms)
    const cleanWet = dehiss(clean, 3)
    expect(20 * Math.log10(statistics(cleanWet)[0].rms / statistics(clean)[0].rms)).toBeGreaterThan(-1.5)
    expect(dehiss(clean, 0)).toEqual(clean)
  })
  it('DeClipper reduces flattened runs and preserves a clean file', () => {
    const a = fixture('clipped'), clean = fixture('clean')
    const op = { type: 'declip' as const, start: 0, end: a.channels[0].length, threshold: 0.699 }
    const wet = processEffect(a, op)
    expect(clippedRuns(wet.channels[0]).length).toBeLessThan(clippedRuns(a.channels[0]).length)
    const target = Float32Array.from(a.channels[0], (_, i) => 0.95 * Math.sin(2 * Math.PI * 997 * i / a.sampleRate))
    expect(error(wet.channels[0], target)).toBeLessThan(error(a.channels[0], target))
    expect(processEffect(clean, { ...op, end: clean.channels[0].length }).channels[0]).toEqual(clean.channels[0])
  })
  it('DeClicker and crackle controls reduce impulses without damaging clean music', () => {
    const a = fixture('clicks-pops'), clean = audioSlice(fixture('clean'), 0, a.channels[0].length)
    for (const crackle of [0, 0.5]) {
      const op = { type: 'declick' as const, start: 0, end: a.channels[0].length, sensitivity: 0.6, maxMs: 2.5, crackle }
      expect(error(processEffect(a, op).channels[0], clean.channels[0])).toBeLessThan(error(a.channels[0], clean.channels[0]) * 0.2)
      expect(error(processEffect(clean, op).channels[0], clean.channels[0])).toBeLessThan(1e-6)
    }
  })
  it('gated LUFS trace agrees with integratedLoudness, including silence gating', () => {
    const clean = fixture('clean'), a = audioSlice(clean, 0, clean.sampleRate * 4)
    a.channels[0].fill(0, 0, a.sampleRate)
    const trace = loudnessTrace(a)
    expect(trace.at(-1)!.integrated).toBeCloseTo(integratedLoudness(a), 7)
    expect(trace.at(-1)!.truePeak).toBeGreaterThanOrEqual(20 * Math.log10(statistics(a)[0].peak) - 0.001)
    expect(trace.at(-1)!.momentary).toBeCloseTo(integratedLoudness(audioSlice(a, a.sampleRate * 3.6, a.sampleRate * 4)), 1)
  })
  it('statistics, problem search and auto trim report real sample positions', () => {
    const a = fixture('clipped'), clean = fixture('clean')
    expect(nextProblem(a, 0, 'clipping')).toBeDefined()
    expect(nextProblem(fixture('clicks-pops'), 0, 'glitch')).toBeDefined()
    expect(nextProblem(clean, 0, 'clipping')).toBeUndefined()
    const padded = { ...clean, channels: [new Float32Array(clean.channels[0].length + 200)] }
    padded.channels[0].set(clean.channels[0], 100)
    const r = audibleRange(padded, -90, 0)
    expect(r.start).toBeGreaterThanOrEqual(100); expect(r.end).toBeLessThanOrEqual(padded.channels[0].length - 100)
    const s = statistics({ sampleRate: 44100, channels: [Float32Array.of(-1, 0, 1)] })[0]
    expect(s).toEqual({ peak: 1, rms: Math.sqrt(2 / 3), dc: 0, clipped: 2, zeroCrossings: 1 })
  })
  it('repairs only the requested channel and range and converts mono/stereo', () => {
    const x = fixture('clean').channels[0].slice(0, 1000), a = { sampleRate: 44100, channels: [x.slice(), x.slice()] }
    a.channels[0][100] = 1
    for (const mode of ['other', 'interpolate', 'replace'] as const) {
      const wet = repairShort(a, 100, 101, mode, 0)
      expect(wet.channels[0][100]).toBeLessThan(1)
      expect(wet.channels[0].slice(0, 100)).toEqual(a.channels[0].slice(0, 100))
      expect(wet.channels[1]).toEqual(a.channels[1])
    }
    expect(() => repairShort(a, 0, 1, 'interpolate', 0)).toThrow()
    const mono = processEffect(a, { type: 'channelOp', start: 0, end: 1000, action: 'monoMix', value: 0 })
    const stereo = processEffect(mono, { type: 'channelOp', start: 0, end: 1000, action: 'stereo', value: 0 })
    expect(stereo.channels).toHaveLength(2); expect(stereo.channels[0]).toEqual(stereo.channels[1])
  })
})
