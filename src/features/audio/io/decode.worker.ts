import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny'
import { parseWav, wavFormat, wavMetadata } from './wav'
import { checkChannelCount, pcmBytes, PCM_WARNING_BYTES } from '../dsp/channels'
import { validateAudio } from '../dsp/types'
import type { AudioData } from '../dsp/types'
export type DecodeRequest = { type: 'decode'; file: File; maxChannels?: number; probe?: boolean } | { type: 'parse'; bytes: Uint8Array<ArrayBuffer> }
export type DecodeResponse = { type: 'decoded'; audio: AudioData; format?: { bitDepth: number; float: boolean } } | { type: 'metadata'; estimatedBytes: number } | { type: 'error'; message: string } | { type: 'fallback'; nativeRate?: number; reason: string } | { type: 'progress'; fraction: number } | { type: 'warning'; message: string }
const scope = globalThis as unknown as { onmessage: ((e: MessageEvent<DecodeRequest>) => void) | null; postMessage: (v: DecodeResponse, transfer?: Transferable[]) => void }
scope.onmessage = e => { void run(e.data) }
async function run(request: DecodeRequest) {
  let input: Input | undefined, nativeRate: number | undefined
  let format: { bitDepth: number; float: boolean } | undefined
  try {
    let audio: AudioData
    if (request.type === 'parse') { format = wavFormat(request.bytes); audio = parseWav(request.bytes) }
    else {
      // PCM WAV bypasses platform channel-layout remapping, including 32 channels.
      const info = await wavMetadata(request.file)
      if (info) {
        format = info.format
        checkChannelCount(info.channels, request.maxChannels ?? 2)
        if (request.probe) { scope.postMessage({ type: 'metadata', estimatedBytes: pcmBytes(info.frames, info.channels) }); return }
        if (info.channels > 2 && info.format) {
          audio = parseWav(await request.file.arrayBuffer())
          scope.postMessage({ type: 'decoded', audio, format }, audio.channels.map(c => c.buffer as ArrayBuffer)); return
        }
      }
      input = new Input({ source: new BlobSource(request.file), formats: ALL_FORMATS })
      const track = await input.getPrimaryAudioTrack()
      if (!track) throw new Error('No audio track found.')
      nativeRate = await track.getSampleRate()
      const duration = await track.computeDuration(), channels = await track.getNumberOfChannels()
      if (duration > 1800) scope.postMessage({ type: 'warning', message: 'This recording is longer than 30 minutes. Decoding and restoration require substantial memory; a phone may struggle.' })
      checkChannelCount(channels, request.maxChannels ?? 2)
      const estimatedBytes = pcmBytes(Math.ceil(duration * nativeRate), channels)
      if (request.probe) { scope.postMessage({ type: 'metadata', estimatedBytes }); return }
      if (estimatedBytes > PCM_WARNING_BYTES) scope.postMessage({ type: 'warning', message: 'Decoded audio requires more than 1.5 GB of PCM memory. Edits and history require additional memory.' })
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
    if (error instanceof Error && /32 channels|Advanced Studio/.test(error.message)) {
      scope.postMessage({ type: 'error', message: error.message }); return
    }
    if (request.type === 'decode' && request.probe) { scope.postMessage({ type: 'fallback', nativeRate, reason: error instanceof Error ? error.message : 'Metadata unavailable' }); return }
    // PCM WAV is decodable even on platforms with no WebCodecs AudioDecoder.
    if (request.type === 'decode') try { const audio = parseWav(await request.file.arrayBuffer()); checkChannelCount(audio.channels.length, request.maxChannels ?? 2); scope.postMessage({ type: 'decoded', audio, format }, audio.channels.map(c => c.buffer as ArrayBuffer)); return } catch { /* continue native/browser fallback */ }
    scope.postMessage({ type: 'fallback', nativeRate, reason: error instanceof Error ? error.message : 'Unable to decode this recording.' })
  } finally { input?.dispose() }
}
