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
export async function decodeAudio(file: File, opts: { signal?: AbortSignal; onProgress?: (p: number) => void; onWarning?: (message: string) => void } = {}): Promise<DecodedAudio> {
  const warnings: string[] = [], check = () => { if (opts.signal?.aborted) throw aborted() }
  check()
  const decoded = await inWorker({ type: 'decode', file }, opts.signal, opts.onProgress, opts.onWarning)
  const finish = (audio: AudioData) => { if (audio.channels[0].length / audio.sampleRate > 1800) warnings.push('This recording is longer than 30 minutes. Processing requires substantial memory and may be slow on a phone.'); return { audio, warnings, format: decoded.type === 'decoded' ? decoded.format : undefined } }
  if (decoded.type === 'decoded') return finish(decoded.audio)
  check()
  try {
    const rate = decoded.type === 'fallback' ? decoded.nativeRate : undefined
    const context = new OfflineAudioContext(2, 1, rate ?? 48000)
    const buffer = await context.decodeAudioData(await file.arrayBuffer()); check()
    if (buffer.numberOfChannels > 2) throw new Error('Please use mono or stereo audio.')
    if (!rate) warnings.push(`Original sample rate could not be read. Browser fallback decoded at ${buffer.sampleRate} Hz; it may have resampled the recording.`)
    return finish({ sampleRate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)) })
  } catch (error) { check(); if (error instanceof DOMException && error.name === 'AbortError') throw error }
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
  } catch { check(); throw new Error('This recording could not be opened. It may be corrupt or use an unsupported codec. Try a WAV, MP3, FLAC, M4A, AAC or OGG file.') }
  finally { await Promise.allSettled([ff.deleteFile(source), ff.deleteFile(target)]) }
}
