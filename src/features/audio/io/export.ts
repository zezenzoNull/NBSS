import { getFFmpeg } from '../../../lib/ffmpeg'
import type { AudioData } from '../dsp/types'
import type { EncodeRequest, EncodeResponse } from './encode.worker'
import type { WavDepth } from './wav'
export interface ExportOptions { format: 'wav' | 'mp3' | 'flac'; sampleRate: number; depth: WavDepth; bitrate: number; vbr: false | 0 | 1 | 2; mono: boolean; dither?: boolean }
export async function exportAudio(audio: AudioData, s: ExportOptions, onProgress?: (fraction: number, stage: string) => void, signal?: AbortSignal): Promise<Blob> {
  if (s.format === 'flac' && !s.mono && audio.channels.length > 8) throw new Error('FLAC supports up to 8 channels. Choose WAV to keep all channels, or mix/extract channels first.')
  if (s.format === 'mp3' && ![32000, 44100, 48000].includes(s.sampleRate)) throw new Error('MP3 at these bitrates requires 32, 44.1 or 48 kHz. Choose 44.1/48 kHz, or use WAV/FLAC to keep the original rate.')
  const bytes = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const worker = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => { worker.terminate(); signal?.removeEventListener('abort', cancel) }, cancel = () => { cleanup(); reject(new DOMException('Cancelled', 'AbortError')) }
    if (signal?.aborted) { cancel(); return }; signal?.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (e: MessageEvent<EncodeResponse>) => { const m = e.data; if (m.type === 'progress') { onProgress?.(m.fraction * (s.format === 'wav' ? 1 : 0.3), m.stage); return }; cleanup(); if (m.type === 'error') reject(new Error(m.message)); else resolve(m.bytes) }
    worker.onerror = e => { cleanup(); reject(new Error(e.message || 'Audio encoding worker failed.')) }
    // Structured clone preserves the playable result; encoding owns its copy inside the worker.
    worker.postMessage({ audio, sampleRate: s.sampleRate, depth: s.format === 'mp3' ? 32 : s.depth, mono: s.mono, stereo: s.format === 'mp3' && audio.channels.length > 2, dither: s.dither } satisfies EncodeRequest)
  })
  if (s.format === 'wav') { onProgress?.(1, 'Ready to save'); return new Blob([bytes], { type: 'audio/wav' }) }
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  onProgress?.(0.3, 'Loading local encoder')
  const ff = await getFFmpeg(), id = `audio-export-${crypto.randomUUID()}`, source = `${id}.wav`, target = `${id}.${s.format}`
  const progress = ({ progress: p }: { progress: number }) => { if (Number.isFinite(p)) onProgress?.(0.3 + 0.7 * Math.max(0, Math.min(1, p)), `Encoding ${s.format.toUpperCase()}`) }
  ff.on('progress', progress)
  try {
    await ff.writeFile(source, bytes)
    const codec = s.format === 'flac' ? ['-c:a', 'flac', '-sample_fmt', s.depth === 16 ? 's16' : 's32', '-bits_per_raw_sample', s.depth === 16 ? '16' : '24'] : ['-c:a', 'libmp3lame', ...(s.vbr === false ? ['-b:a', `${Math.max(128, Math.min(320, s.bitrate))}k`] : ['-q:a', String(s.vbr)])]
    const exit = await ff.exec(['-i', source, ...codec, target], undefined, { signal })
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    if (exit !== 0) throw new Error(`${s.format.toUpperCase()} encoding failed. Try WAV export.`)
    const encoded = await ff.readFile(target)
    if (typeof encoded === 'string') throw new Error('The encoder did not return audio data.')
    onProgress?.(1, 'Ready to save'); return new Blob([new Uint8Array(encoded.buffer as ArrayBuffer, encoded.byteOffset, encoded.byteLength)], { type: s.format === 'mp3' ? 'audio/mpeg' : 'audio/flac' })
  } finally { ff.off('progress', progress); await Promise.allSettled([ff.deleteFile(source), ff.deleteFile(target)]) }
}
