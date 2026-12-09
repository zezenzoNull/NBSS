// Lazily-loaded, self-hosted, single-threaded ffmpeg.wasm.
// Single-threaded core is used because GitHub Pages cannot send COOP/COEP headers,
// so SharedArrayBuffer (needed by the multi-threaded core) is usually unavailable.
// Shared by: audio export (MP3/FLAC encoding) and the video joiner fallback engine.
import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'

let instance: Promise<FFmpeg> | null = null

const logListeners = new WeakMap<FFmpeg, Map<(line: string) => void, (event: { message: string }) => void>>()

/** Subscribe with a stable handler and dispose it in finally; repeated subscriptions are deduplicated. */
export function subscribeFFmpegLog(ff: FFmpeg, onLog: (line: string) => void): () => void {
  let listeners = logListeners.get(ff)
  if (!listeners) { listeners = new Map(); logListeners.set(ff, listeners) }
  if (!listeners.has(onLog)) {
    const handler = ({ message }: { message: string }) => onLog(message)
    listeners.set(onLog, handler)
    ff.on('log', handler)
  }
  return () => removeFFmpegLog(ff, onLog)
}

export function removeFFmpegLog(ff: FFmpeg, onLog: (line: string) => void): void {
  const listeners = logListeners.get(ff)
  const handler = listeners?.get(onLog)
  if (handler) { ff.off('log', handler); listeners?.delete(onLog) }
}

export function getFFmpeg(onLog?: (line: string) => void): Promise<FFmpeg> {
  if (!instance) {
    instance = (async () => {
      const ff = new FFmpeg()
      const base = `${import.meta.env.BASE_URL}ffmpeg/`
      await ff.load({
        coreURL: await toBlobURL(`${base}ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${base}ffmpeg-core.wasm`, 'application/wasm'),
      })
      return ff
    })()
    instance.catch(() => { instance = null })
  }
  return instance.then(ff => {
    if (onLog) subscribeFFmpegLog(ff, onLog)
    return ff
  })
}

/** Terminate the worker (frees all wasm memory). Next getFFmpeg() call reloads it. */
export async function resetFFmpeg(): Promise<void> {
  if (!instance) return
  const p = instance
  instance = null
  try { (await p).terminate() } catch { /* already dead */ }
}
