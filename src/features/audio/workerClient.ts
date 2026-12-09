import type { AudioData, RestorationSettings } from './dsp/types'
import type { AnalyzedAudio, AudioRequest, AudioResponse, RestoredAudio } from './worker/protocol'
export type { AnalyzedAudio, RestoredAudio, AudioVisuals } from './worker/protocol'
export type AudioProgress = (p: { stage: string; fraction: number }) => void
type Pending = { resolve: (v: AnalyzedAudio | RestoredAudio) => void; reject: (e: Error) => void; progress?: AudioProgress }
/** One job per client. Cancellation terminates the worker, including a busy synchronous DSP block.
 * After cancel(), call analyze() again to reload its source. No SharedArrayBuffer is needed. */
export class AudioWorkerClient {
  private worker: Worker | undefined
  private sequence = 0
  private pending: Pending | undefined
  private activeId = 0
  private getWorker(): Worker {
    if (this.worker) return this.worker
    const worker = new Worker(new URL('./worker/restore.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<AudioResponse>) => {
      const m = e.data, p = this.pending
      if (!p || m.id !== this.activeId) return
      if (m.type === 'progress') { p.progress?.({ stage: m.stage, fraction: m.fraction }); return }
      this.pending = undefined
      if (m.type === 'analyzed' || m.type === 'restored') p.resolve(m.result)
      else p.reject(m.type === 'cancelled' ? new DOMException('Cancelled', 'AbortError') : new Error(m.message))
    }
    worker.onerror = e => { this.pending?.reject(new Error(e.message || 'Audio worker failed.')); this.pending = undefined; worker.terminate(); this.worker = undefined }
    this.worker = worker; return worker
  }
  private request(message: AudioRequest, transfer: Transferable[], progress?: AudioProgress): Promise<AnalyzedAudio | RestoredAudio> {
    if (this.pending) return Promise.reject(new Error('Another audio operation is still running.'))
    return new Promise((resolve, reject) => { try { const w = this.getWorker(); this.activeId = message.id; this.pending = { resolve, reject, progress }; w.postMessage(message, transfer) } catch (e) { this.pending = undefined; reject(e) } })
  }
  /** Ownership of input channel buffers transfers to the worker. Use returned audio for playback. */
  async analyze(audio: AudioData, progress?: AudioProgress): Promise<AnalyzedAudio> { return await this.request({ id: ++this.sequence, type: 'analyze', audio }, [...new Set(audio.channels.map(c => c.buffer as ArrayBuffer))], progress) as AnalyzedAudio }
  async restore(settings: RestorationSettings, progress?: AudioProgress): Promise<RestoredAudio> { return await this.request({ id: ++this.sequence, type: 'restore', settings }, [], progress) as RestoredAudio }
  cancel(): void { this.worker?.postMessage({ id: this.activeId, type: 'cancel' } satisfies AudioRequest); this.worker?.terminate(); this.worker = undefined; this.pending?.reject(new DOMException('Cancelled', 'AbortError')); this.pending = undefined }
  dispose(): void { this.cancel() }
}
