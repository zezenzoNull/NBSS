import { afterEach, describe, expect, it, vi } from 'vitest'
import { StudioPlayback } from '../../src/features/studio/playback'
import { moveAnnotations } from '../../src/features/studio/annotations'

vi.mock('../../src/lib/audioUnlock', () => ({ unlockAudio: () => {} }))
class FakeContext {
  currentTime = 0
  state = 'running'
  destination = {}
  sources: { loop: boolean; loopStart: number; loopEnd: number; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; onended?: () => void; buffer?: unknown; connect: () => void }[] = []
  createAnalyser() { return { fftSize: 2048, connect() {} } }
  createChannelSplitter() { return { connect() {} } }
  createBuffer(channels: number, frames: number, rate: number) { return { duration: frames / rate, numberOfChannels: channels, copyToChannel() {} } }
  createBufferSource() { const source = { loop: false, loopStart: 0, loopEnd: 0, start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), connect() {} }; this.sources.push(source); return source }
  async resume() {}
  async close() {}
}
afterEach(() => vi.unstubAllGlobals())
function setup() {
  const context = new FakeContext()
  vi.stubGlobal('AudioContext', class { constructor() { return context } })
  const p = new StudioPlayback()
  p.setAudio({ sampleRate: 8000, channels: [new Float32Array(12 * 8000)] })
  return { p, context }
}
describe('transport review regressions', () => {
  it('keeps a paused position visible and Stop returns to the original start', async () => {
    const { p, context } = setup()
    await p.play(2, 4.5, false)
    context.currentTime = 1.25; p.pause()
    expect(p.isPaused).toBe(true); expect(p.position).toBe(3.25)
    p.stop(); expect(p.isPaused).toBe(false); expect(p.position).toBe(2)
  })
  it('preserves selection loop bounds after pause and resume', async () => {
    const { p, context } = setup()
    await p.play(2, 4.5, true, 2)
    context.currentTime = 1; p.pause()
    await p.play(p.position, p.range.end, true, p.range.start)
    context.currentTime = 3
    expect(p.range).toEqual({ start: 2, end: 4.5 }); expect(p.position).toBe(2.5)
  })
  it('loop toggle keeps Play All range and seeks outside a selection continue to the file end', async () => {
    const { p, context } = setup()
    await p.play(0, 12, true)
    context.currentTime = 7; p.setLooping(false); await Promise.resolve()
    expect(p.range).toEqual({ start: 0, end: 12 }); expect(p.position).toBe(7)
    expect(context.sources.at(-1)!.loop).toBe(false)
    await p.play(2, 4.5, false)
    p.seek(9); await Promise.resolve()
    expect(p.isPlaying).toBe(true); expect(p.position).toBe(9); expect(p.range.end).toBe(12)
  })
  it('moves markers and regions with exact edits, crops and duration changes', () => {
    const items = [{ id: 'a', name: 'Phrase', start: 20, end: 40 }, { id: 'b', name: 'End', start: 80, end: 80 }]
    expect(moveAnnotations(items, { type: 'delete', start: 30, end: 50 }, 100, 80).map(({start, end}) => [start, end])).toEqual([[20, 30], [60, 60]])
    expect(moveAnnotations(items, { type: 'crop', start: 10, end: 50 }, 100, 40).map(({start, end}) => [start, end])).toEqual([[10, 30]])
    expect(moveAnnotations(items, { type: 'insertSilence', start: 10, frames: 5 }, 100, 105).map(({start, end}) => [start, end])).toEqual([[25, 45], [85, 85]])
  })
})
