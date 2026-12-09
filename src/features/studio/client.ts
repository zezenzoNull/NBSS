import type { Requests, Results, Request, Response } from './protocol'
export class StudioClient {
  private worker?: Worker
  private sequence = 0
  private pending = new Map<
    number,
    {
      resolve: (v: unknown) => void
      reject: (e: Error) => void
      progress?: (p: number, stage: string) => void
    }
  >()
  request<K extends keyof Requests>(
    type: K,
    data: Requests[K],
    progress?: (p: number, stage: string) => void
  ): Promise<Results[K]> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./studio.worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = ({ data: m }: MessageEvent<Response>) => {
        const p = this.pending.get(m.id)
        if (!p) return
        if (m.type === 'progress') {
          p.progress?.(m.fraction, m.stage)
          return
        }
        this.pending.delete(m.id)
        if (m.type === 'error') p.reject(new Error(m.message))
        else p.resolve(m.data)
      }
      this.worker.onerror = (e) => this.cancel(new Error(e.message || 'Studio worker failed.'))
    }
    const id = ++this.sequence
    return new Promise<Results[K]>((resolve, reject) => {
      this.pending.set(id, { resolve: (v) => resolve(v as Results[K]), reject, progress })
      try {
        this.worker!.postMessage({ id, type, data } as Request)
      } catch (error) {
        this.pending.delete(id)
        reject(error)
      }
    })
  }
  cancel(
    error: Error = new DOMException('Cancelled. The previous edit is unchanged.', 'AbortError')
  ) {
    this.worker?.terminate()
    this.worker = undefined
    for (const p of this.pending.values()) p.reject(error)
    this.pending.clear()
  }
}
