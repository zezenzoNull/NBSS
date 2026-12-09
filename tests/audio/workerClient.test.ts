import { afterEach, expect, it, vi } from 'vitest'
import { AudioWorkerClient } from '../../src/features/audio/workerClient'
import type { AudioRequest, AudioResponse } from '../../src/features/audio/worker/protocol'
class TestWorker {
  static all: TestWorker[] = []
  onmessage: ((e: MessageEvent<AudioResponse>) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  messages: { message: AudioRequest; transfer: Transferable[] }[] = []
  terminated = false
  constructor() { TestWorker.all.push(this) }
  postMessage(message: AudioRequest, transfer: Transferable[] = []) { this.messages.push({ message, transfer }) }
  terminate() { this.terminated = true }
}
afterEach(() => { vi.unstubAllGlobals(); TestWorker.all = [] })
it('transfers analysis buffers, rejects overlapping jobs, and immediately terminates cancellation', async () => {
  vi.stubGlobal('Worker', TestWorker)
  const client = new AudioWorkerClient(), audio = { sampleRate: 44100, channels: [new Float32Array(44100)] }
  const operation = client.analyze(audio), rejection = expect(operation).rejects.toMatchObject({ name: 'AbortError' })
  await expect(client.analyze(audio)).rejects.toThrow('Another audio operation')
  const first = TestWorker.all[0]
  expect(first.messages[0].transfer).toEqual([audio.channels[0].buffer])
  client.cancel(); await rejection; expect(first.terminated).toBe(true); expect(first.messages.at(-1)?.message.type).toBe('cancel')
  const next = client.analyze(audio), nextRejection = expect(next).rejects.toMatchObject({ name: 'AbortError' })
  expect(TestWorker.all.length).toBe(2); client.dispose(); await nextRejection
})
it('delivers measured progress and worker errors to the current operation', async () => {
  vi.stubGlobal('Worker', TestWorker)
  const client = new AudioWorkerClient(), progress = vi.fn(), pending = client.analyze({ sampleRate: 48000, channels: [new Float32Array(100)] }, progress)
  const rejected = expect(pending).rejects.toThrow('Bad samples'), worker = TestWorker.all[0], id = worker.messages[0].message.id
  worker.onmessage?.({ data: { id: id + 1, type: 'progress', stage: 'stale', fraction: 0.9 } } as MessageEvent<AudioResponse>)
  expect(progress).not.toHaveBeenCalled()
  worker.onmessage?.({ data: { id, type: 'progress', stage: 'Measuring spectrum', fraction: 0.25 } } as MessageEvent<AudioResponse>)
  expect(progress).toHaveBeenCalledWith({ stage: 'Measuring spectrum', fraction: 0.25 })
  worker.onmessage?.({ data: { id, type: 'error', message: 'Bad samples' } } as MessageEvent<AudioResponse>)
  await rejected; client.dispose()
})
it('deduplicates aliased dual-mono transfer buffers', async () => {
  vi.stubGlobal('Worker', TestWorker)
  const client = new AudioWorkerClient(), x = new Float32Array(100), operation = client.analyze({ sampleRate: 44100, channels: [x, x] }), rejection = expect(operation).rejects.toMatchObject({ name: 'AbortError' })
  expect(TestWorker.all[0].messages[0].transfer).toEqual([x.buffer]); client.dispose(); await rejection
})
