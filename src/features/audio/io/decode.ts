import { checkChannelCount, PCM_WARNING_BYTES } from '../dsp/channels'
import { getFFmpeg } from '../../../lib/ffmpeg'
import type { AudioData } from '../dsp/types'
import type { DecodeRequest, DecodeResponse } from './decode.worker'
export interface DecodedAudio { audio: AudioData; warnings: string[]; format?: { bitDepth: number; float: boolean } }
const aborted = () => new DOMException('Cancelled', 'AbortError')
function inWorker(request: DecodeRequest, signal?: AbortSignal, onProgress?: (fraction: number) => void, onWarning?: (message: string) => void): Promise<DecodeResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => { worker.terminate(); signal?.removeEventListener('abort', cancel) }
    const cancel = () => { cleanup(); reject(aborted()) }
    if (signal?.aborted) { cancel(); return }
    signal?.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (e: MessageEvent<DecodeResponse>) => { if (e.data.type === 'progress') { onProgress?.(e.data.fraction); return }; if (e.data.type === 'warning') { onWarning?.(e.data.message); return }; cleanup(); resolve(e.data) }
    worker.onerror = e => { cleanup(); reject(new Error(e.message || 'Audio decoding worker failed.')) }
    worker.postMessage(request, request.type === 'parse' ? [request.bytes.buffer] : [])
  })
}
export async function decodeAudio(file: File, opts: { signal?: AbortSignal; onProgress?: (p: number) => void; onWarning?: (message: string) => void; maxChannels?: number; approveLargeAudio?: (estimatedBytes: number) => Promise<boolean> } = {}): Promise<DecodedAudio> {
  const warnings: string[] = [], check = () => { if (opts.signal?.aborted) throw aborted() }
  check()
  if (opts.approveLargeAudio) {
    const info = await inWorker({ type: 'decode', file, maxChannels: opts.maxChannels, probe: true }, opts.signal)
    if (info.type === 'error') throw new Error(info.message)
    if (info.type === 'metadata' && info.estimatedBytes > PCM_WARNING_BYTES &&
        !await opts.approveLargeAudio(info.estimatedBytes)) throw aborted()
  }
  const decoded = await inWorker({ type: 'decode', file, maxChannels: opts.maxChannels }, opts.signal, opts.onProgress, opts.onWarning)
  if (decoded.type === 'error') throw new Error(decoded.message)
  const finish = (audio: AudioData) => { checkChannelCount(audio.channels.length, opts.maxChannels ?? 2); if (audio.channels[0].length / audio.sampleRate > 1800) warnings.push('This recording is longer than 30 minutes. Processing requires substantial memory and may be slow on a phone.'); return { audio, warnings, format: decoded.type === 'decoded' ? decoded.format : undefined } }
  if (decoded.type === 'decoded') return finish(decoded.audio)
  check()
  try {
    const rate = decoded.type === 'fallback' ? decoded.nativeRate : undefined
    const context = new OfflineAudioContext(2, 1, rate ?? 48000)
    const buffer = await context.decodeAudioData(await file.arrayBuffer()); check()
    checkChannelCount(buffer.numberOfChannels, opts.maxChannels ?? 2)
    if (!rate) warnings.push(`Original sample rate could not be read. Browser fallback decoded at ${buffer.sampleRate} Hz; it may have resampled the recording.`)
    return finish({ sampleRate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)) })
  } catch (error) { if (error instanceof Error && /32 channels|Advanced Studio/.test(error.message)) throw error; check(); if (error instanceof DOMException && error.name === 'AbortError') throw error }
  const ff = await getFFmpeg(), id = `audio-decode-${crypto.randomUUID()}`, source = `${id}.input`, target = `${id}.wav`
  try {
    check(); await ff.writeFile(source, new Uint8Array(await file.arrayBuffer()))
    const code = await ff.exec(['-i', source, '-vn', '-c:a', 'pcm_f32le', target], undefined, { signal: opts.signal })
    check(); if (code !== 0) throw new Error('Decoder rejected this recording.')
    const bytes = await ff.readFile(target)
    if (typeof bytes === 'string') throw new Error('Decoder returned invalid audio.')
    const parsed = await inWorker({ type: 'parse', bytes: new Uint8Array(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength) }, opts.signal)
    if (parsed.type !== 'decoded') throw new Error('Decoder returned an unsupported audio layout.')
    return finish(parsed.audio)
  } catch (error) { if (error instanceof Error && /32 channels|Advanced Studio/.test(error.message)) throw error; check(); throw new Error('This recording could not be opened. It may be corrupt or use an unsupported codec. Try a WAV, MP3, FLAC, M4A, AAC or OGG file.') }
  finally { await Promise.allSettled([ff.deleteFile(source), ff.deleteFile(target)]) }
}
