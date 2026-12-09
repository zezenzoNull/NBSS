import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny'
import { parseWav, wavFormat } from './wav'
import { validateAudio } from '../dsp/types'
import type { AudioData } from '../dsp/types'
export type DecodeRequest = { type: 'decode'; file: File } | { type: 'parse'; bytes: Uint8Array<ArrayBuffer> }
export type DecodeResponse = { type: 'decoded'; audio: AudioData; format?: { bitDepth: number; float: boolean } } | { type: 'fallback'; nativeRate?: number; reason: string } | { type: 'progress'; fraction: number } | { type: 'warning'; message: string }
const scope = globalThis as unknown as { onmessage: ((e: MessageEvent<DecodeRequest>) => void) | null; postMessage: (v: DecodeResponse, transfer?: Transferable[]) => void }
scope.onmessage = e => { void run(e.data) }
async function run(request: DecodeRequest) {
  let input: Input | undefined, nativeRate: number | undefined
  const format = request.type === 'decode' ? wavFormat(await request.file.arrayBuffer()) : wavFormat(request.bytes)
  try {
    let audio: AudioData
    if (request.type === 'parse') audio = parseWav(request.bytes)
    else {
      input = new Input({ source: new BlobSource(request.file), formats: ALL_FORMATS })
      const track = await input.getPrimaryAudioTrack()
      if (!track) throw new Error('No audio track found.')
      nativeRate = await track.getSampleRate()
      const duration = await track.computeDuration(), channels = await track.getNumberOfChannels()
      if (duration > 1800) scope.postMessage({ type: 'warning', message: 'This recording is longer than 30 minutes. Decoding and restoration require substantial memory; a phone may struggle.' })
      if (channels > 2) throw new Error('Please use a mono or stereo recording.')
      const chunks: { channels: Float32Array[]; offset: number }[] = []; let frames = 0, firstTimestamp: number | undefined
      for await (const sample of new AudioSampleSink(track).samples()) {
        try {
          if (sample.sampleRate !== nativeRate || sample.numberOfChannels !== channels) throw new Error('The recording changes sample rate or channel layout.')
          firstTimestamp ??= sample.timestamp
          const offset = Math.max(0, Math.round((sample.timestamp - firstTimestamp) * nativeRate))
          const planar = Array.from({ length: channels }, (_, c) => { const x = new Float32Array(sample.numberOfFrames); sample.copyTo(x, { planeIndex: c, format: 'f32-planar' }); return x })
          chunks.push({ channels: planar, offset }); frames = Math.max(frames, offset + sample.numberOfFrames)
          scope.postMessage({ type: 'progress', fraction: Math.min(1, sample.timestamp / Math.max(duration, 0.01)) })
        } finally { sample.close() }
      }
      const planar = Array.from({ length: channels }, () => new Float32Array(frames))
      for (const chunk of chunks) chunk.channels.forEach((x, c) => planar[c].set(x, chunk.offset))
      audio = { sampleRate: nativeRate, channels: planar }
    }
    validateAudio(audio); scope.postMessage({ type: 'decoded', audio, format }, audio.channels.map(c => c.buffer as ArrayBuffer))
  } catch (error) {
    // PCM WAV is decodable even on platforms with no WebCodecs AudioDecoder.
    if (request.type === 'decode') try { const audio = parseWav(await request.file.arrayBuffer()); scope.postMessage({ type: 'decoded', audio, format }, audio.channels.map(c => c.buffer as ArrayBuffer)); return } catch { /* continue native/browser fallback */ }
    scope.postMessage({ type: 'fallback', nativeRate, reason: error instanceof Error ? error.message : 'Unable to decode this recording.' })
  } finally { input?.dispose() }
}
