import { emptyClip, type ClipInfo, type JoinSettings, type VideoEngine } from '../types'
import type { WorkerRequest, WorkerResponse } from './protocol'

/** Decode a file's audio with the browser's media stack (AVFoundation on Apple, FFmpeg in Chrome).
 * Used when WebCodecs' AudioDecoder fails. Reads the whole file, so it is only used per clip, on demand. */
async function decodeAudioOnMain(file: File): Promise<{ sampleRate: number; channels: Float32Array[] }> {
  const Ctx = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) throw new Error('This browser has no audio decoder available.')
  const ctx = new Ctx()
  try {
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer())
    return { sampleRate: buffer.sampleRate,
      channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice()) }
  } finally { void ctx.close().catch(() => {}) }
}

function runWorker(request: WorkerRequest, signal?: AbortSignal, onProgress?: (response: Extract<WorkerResponse, { type: 'progress' }>) => void,
  onNotice?: (message: string) => void): Promise<WorkerResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./join.worker.ts', import.meta.url), { type: 'module' })
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (result?: WorkerResponse, error?: unknown) => {
      clearTimeout(timer); signal?.removeEventListener('abort', abort); worker.terminate()
      if (error) reject(error); else if (result) resolve(result)
    }
    const abort = () => {
      worker.postMessage({ type: 'cancel' } satisfies WorkerRequest)
      // Allow output.cancel()/writable.abort()/OPFS removal to finish before terminating.
      timer = setTimeout(() => finish(undefined, new DOMException('Export cancelled', 'AbortError')), 5000)
    }
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === 'progress') { onProgress?.(data); return }
      if (data.type === 'notice') { onNotice?.(data.message); return }
      if (data.type === 'decodeAudio') {
        const { requestId } = data
        decodeAudioOnMain(data.file).then(
          ({ sampleRate, channels }) => worker.postMessage({ type: 'decodedAudio', requestId, sampleRate, channels } satisfies WorkerRequest,
            channels.map(c => c.buffer as ArrayBuffer)),
          (e: unknown) => worker.postMessage({ type: 'decodedAudio', requestId, error: e instanceof Error ? e.message : String(e) } satisfies WorkerRequest))
        return
      }
      if (data.type === 'error') finish(undefined, data.aborted || signal?.aborted ? new DOMException('Export cancelled', 'AbortError') : new Error(data.message))
      else if (signal?.aborted) finish(undefined, new DOMException('Export cancelled', 'AbortError'))
      else finish(data)
    }
    worker.onerror = event => finish(undefined, new Error(event.message || 'The video worker stopped. Try Small quality or the FFmpeg fallback.'))
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) finish(undefined, new DOMException('Export cancelled', 'AbortError'))
    else worker.postMessage(request)
  })
}
export async function probeVideo(file: File): Promise<ClipInfo> {
  try {
    const response = await runWorker({ type: 'probe', file })
    if (response.type !== 'probe') throw new Error('Could not read this video.')
    if (response.thumbnail) response.info.thumbnailUrl = URL.createObjectURL(response.thumbnail)
    return response.info
  } catch (e) { return { ...emptyClip(file), error: e instanceof Error ? e.message : 'Could not read this file.' } }
}
export async function supportsAvc(settings: JoinSettings, width = 1280, height = 720): Promise<boolean> {
  if (typeof Worker !== 'function') return false
  try { const result = await runWorker({ type: 'support', settings, width, height }); return result.type === 'support' && result.supported }
  catch { return false }
}
export const webcodecsEngine: VideoEngine = {
  id: 'webcodecs',
  isSupported: async () => typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function' &&
    typeof AudioDecoder === 'function' && typeof OffscreenCanvas === 'function',
  probe: probeVideo,
  async join(clips, settings, sink, opts) {
    try {
      const response = await runWorker({ type: 'join', clips, settings, destination: sink.destination }, opts.signal,
        ({ progress }) => opts.onProgress(progress), opts.onNotice)
      if (response.type !== 'done') throw new Error('The video worker did not return a finished file.')
      opts.signal.throwIfAborted()
      if (response.buffer) await sink.complete({ blob: new Blob([response.buffer], { type: 'video/mp4' }) })
      else if (sink.destination.kind === 'file') await sink.complete({ handle: sink.destination.handle })
      else if (sink.destination.kind === 'opfs') {
        const root = await navigator.storage.getDirectory()
        const handle = await root.getFileHandle(sink.destination.name)
        await sink.complete({ blob: await handle.getFile(), tempName: sink.destination.name })
      }
    } catch (e) {
      if (sink.destination.kind === 'opfs') {
        const name = sink.destination.name
        await navigator.storage.getDirectory().then(root => root.removeEntry(name)).catch(() => {})
      }
      throw e
    }
  },
}
