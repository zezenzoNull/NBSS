import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { DecodeRequest, DecodeResponse } from '../../src/features/audio/io/decode.worker'
import { channelFixture } from './fixtures'

// PCM decoding must work without WebCodecs, with the actual worker request handler.
vi.mock('mediabunny', () => ({ ALL_FORMATS: [], AudioSampleSink: class {}, BlobSource: class {}, Input: class { constructor() { throw new Error('No platform decoder') } } }))
beforeAll(async () => {
  vi.stubGlobal('onmessage', undefined)
  vi.stubGlobal('postMessage', undefined)
  await import('../../src/features/audio/io/decode.worker')
})
afterAll(() => vi.unstubAllGlobals())
function request(data: DecodeRequest): Promise<DecodeResponse> {
  return new Promise(resolve => {
    globalThis.postMessage = ((result: DecodeResponse) => { if (result.type !== 'progress' && result.type !== 'warning') resolve(result) }) as typeof globalThis.postMessage
    globalThis.onmessage!(new MessageEvent('message', { data }))
  })
}
describe('Studio worker decoding and Auto Restore guard', () => {
  it.each([6, 32])('keeps %i distinct channels with no WebCodecs', async count => {
    const fixture = channelFixture(count)
    const result = await request({ type: 'decode', maxChannels: 32, file: new File([fixture.bytes], `${count}.wav`) })
    expect(result.type).toBe('decoded')
    if (result.type !== 'decoded') throw new Error('Expected PCM')
    expect(result.audio.channels).toHaveLength(count)
    result.audio.channels.forEach((ch, c) => expect(ch).toEqual(fixture.audio.channels[c]))
  })
  it('redirects multichannel Auto Restore input to the Advanced Studio', async () => {
    const result = await request({ type: 'decode', file: new File([channelFixture(6).bytes], 'six.wav') })
    expect(result).toMatchObject({ type: 'error', message: expect.stringContaining('Advanced Studio') })
  })
  it('rejects more than 32 channels before decoding or fallback', async () => {
    const result = await request({ type: 'decode', maxChannels: 32, file: new File([channelFixture(33).bytes], '33.wav') })
    expect(result).toMatchObject({ type: 'error', message: expect.stringContaining('more than 32') })
  })
  it('estimates >1.5 GB PCM from the header before allocating any channel arrays', async () => {
    const header = channelFixture(16).bytes.slice(0, 44), view = new DataView(header.buffer)
    view.setUint32(40, 600 * 48000 * 16 * 4, true)
    const result = await request({ type: 'decode', probe: true, maxChannels: 32, file: new File([header], 'large.wav') })
    expect(result).toEqual({ type: 'metadata', estimatedBytes: 1843200000 })
  })
  it('reads metadata past large chunks without decoding the intervening bytes', async () => {
    const fixture = channelFixture(6), padded = new Uint8Array(fixture.bytes.length + 70008)
    padded.set(fixture.bytes.subarray(0, 36)); padded.set(new TextEncoder().encode('JUNK'), 36)
    const view = new DataView(padded.buffer)
    view.setUint32(40, 70000, true); padded.set(fixture.bytes.subarray(36), 70044)
    view.setUint32(4, padded.length - 8, true)
    const result = await request({ type: 'decode', probe: true, maxChannels: 32, file: new File([padded], 'bwf.wav') })
    expect(result).toEqual({ type: 'metadata', estimatedBytes: 4096 * 6 * 4 })
  })
})
