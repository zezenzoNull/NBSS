import { describe, expect, it } from 'vitest'
import { channelFixture } from './fixtures'
import { parseWav, encodeWav } from '../../src/features/audio/io/wav'
import { checkChannelCount, extractChannels, mergeChannels, mixChannels, splitChannels, pcmBytes, PCM_WARNING_BYTES } from '../../src/features/audio/dsp/channels'
import { applyOp, RenderCache, sourceKey } from '../../src/features/studio/render'
import { addOp, createProject, parseProject, serializeProject, type EffectOp, type SourceRef } from '../../src/features/studio/project'

const identical = (a: Float32Array, b: Float32Array) => expect(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).toEqual(new Uint8Array(b.buffer, b.byteOffset, b.byteLength))
const ref: SourceRef = { sampleRate: 8000, channels: 6, frames: 4096, durationSec: 4096 / 8000, fileName: 'six.wav', idbKey: 'six' }
describe('multichannel PCM editing', () => {
  it.each([6, 32])('decodes and exports %i channels in sample-exact order', count => {
    const fixture = channelFixture(count), decoded = parseWav(fixture.bytes)
    expect(decoded.channels).toHaveLength(count)
    decoded.channels.forEach((ch, c) => identical(ch, fixture.audio.channels[c]))
    const encoded = encodeWav(decoded, 32), view = new DataView(encoded.buffer)
    expect(view.getUint16(22, true)).toBe(count)
    // Independently inspect interleaved output, rather than trusting only round-trip parsing.
    for (let c = 0; c < count; c++) for (let i = 0; i < 4096; i++) expect(view.getFloat32(44 + (i * count + c) * 4, true)).toBe(fixture.audio.channels[c][i])
  })
  const operations: EffectOp[] = [
    { type: 'normalize', mode: 'peak', target: -1, start: 0, end: 4096 },
    { type: 'normalize', mode: 'lufs', target: -20, start: 0, end: 4096 },
    { type: 'gain', db: 6, start: 0, end: 4096 },
    { type: 'reverse', start: 5, end: 4000 },
    { type: 'silence', start: 100, end: 1000 },
    { type: 'dc', start: 10, end: 4000 },
    { type: 'filter', kind: 'lowpass', hz: 1000, q: 0.7, start: 10, end: 4000 },
    { type: 'fade', direction: 'out', shape: 'linear', start: 0, end: 4096 },
    { type: 'spectralAttenuate', lowHz: 0, highHz: 4000, db: -24, fftSize: 256, start: 512, end: 3072 },
    { type: 'repair', mode: 'interpolate', channel: 0, start: 100, end: 110 },
  ]
  it.each(operations)('$type touches only enabled channels', op => {
    const { audio } = channelFixture(6), original = audio.channels.map(ch => ch.slice())
    const result = applyOp(audio, { ...op, enabledChannels: [0, 2, 3, 4, 5] })
    identical(result.channels[1], original[1])
    expect(result.channels[0]).not.toEqual(original[0])
    audio.channels.forEach((ch, c) => identical(ch, original[c]))
  })
  it('Cut/Paste restores every sample on six channels even with a disabled lane', () => {
    const { audio } = channelFixture(6)
    const clip = { ...ref, idbKey: 'clip', frames: 21 }
    const cut = applyOp(audio, { type: 'cut', start: 17, end: 38 })
    const pasted = applyOp(cut, { type: 'paste', start: 17, end: 17, clip }, new Map([[sourceKey(clip), { ...audio, channels: audio.channels.map(ch => ch.slice(17, 38)) }]]))
    pasted.channels.forEach((ch, c) => identical(ch, audio.channels[c]))
  })
  it('persists channel selection and replays undo/redo exactly', () => {
    const { audio } = channelFixture(6)
    const project = addOp({ ...createProject(ref), enabledChannels: [0] }, { type: 'gain', start: 0, end: 4096, db: 6, enabledChannels: [0] })
    const saved = parseProject(serializeProject(project)), cache = new RenderCache()
    const result = cache.render(audio, saved)
    expect(saved.enabledChannels).toEqual([0]); expect(saved.ops[0]).toMatchObject({ enabledChannels: [0] })
    identical(cache.render(audio, { ...saved, cursor: 0 }).channels[0], audio.channels[0])
    identical(cache.render(audio, saved).channels[0], result.channels[0])
    for (let c = 1; c < 6; c++) identical(result.channels[c], audio.channels[c])
  })
  it.each([6, 32])('odd/even monitoring mix of %i channels is bounded without mutating PCM', count => {
    const { audio } = channelFixture(count)
    audio.channels.forEach((ch, c) => ch.fill(c % 2 ? -3 : 2))
    const mix = mixChannels(audio, 2)
    expect(mix.channels).toHaveLength(2)
    for (const ch of mix.channels) for (const v of ch) expect(Math.abs(v)).toBeLessThanOrEqual(1)
    expect(mix.channels[0][0]).toBeCloseTo(2 / 3); expect(mix.channels[1][0]).toBe(-1)
    expect(audio.channels[0][0]).toBe(2)
  })
  it('extracts, mixes, splits and merges in declared channel order', () => {
    const { audio } = channelFixture(6)
    const extracted = extractChannels(audio, [4, 1, 0])
    identical(extracted.channels[0], audio.channels[4]); identical(extracted.channels[1], audio.channels[1])
    const split = splitChannels(audio), merged = mergeChannels(split)
    expect(split).toHaveLength(6); merged.channels.forEach((ch, c) => identical(ch, audio.channels[c]))
    const mono = mixChannels(audio, 1), stereo = mixChannels(audio, 2)
    expect(mono.channels[0][1]).toBeCloseTo(audio.channels.reduce((n, ch) => n + ch[1] / 6, 0))
    expect(stereo.channels[0][1]).toBeCloseTo((audio.channels[0][1] + audio.channels[2][1] + audio.channels[4][1]) / 3)
    for (const action of ['extract', 'mixStereo', 'mixMono'] as const) expect(applyOp(audio, { type: 'channelOp', start: 0, end: 4096, action, indices: [4, 1, 0], value: 0 }).channels.length).toBe(action === 'extract' ? 3 : action === 'mixStereo' ? 2 : 1)
  })
  it('pads unequal mono lengths and rejects mismatched rates/layouts and >32 channels', () => {
    const a = { sampleRate: 8000, channels: [Float32Array.of(0.2, 0.4)] }
    const result = mergeChannels([a, { ...a, channels: [Float32Array.of(0.7)] }])
    expect(result.channels[1][1]).toBe(0)
    expect(() => mergeChannels([a, { ...a, sampleRate: 44100 }])).toThrow('same sample rate')
    expect(() => mergeChannels([result])).toThrow('mono')
    expect(() => extractChannels(result, [])).toThrow()
    expect(() => extractChannels(result, [0, 0])).toThrow()
    expect(() => parseWav(channelFixture(33).bytes)).toThrow('32 channels')
    expect(() => checkChannelCount(6, 2)).toThrow('Advanced Studio')
    expect(pcmBytes(600 * 48000, 8)).toBe(921600000)
    expect(pcmBytes(600 * 48000, 16)).toBeGreaterThan(PCM_WARNING_BYTES)
  })
})
