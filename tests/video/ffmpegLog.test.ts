import { describe, expect, it, vi } from 'vitest'
vi.mock('@ffmpeg/ffmpeg', () => ({ FFmpeg: class {} }))
vi.mock('@ffmpeg/util', () => ({ toBlobURL: vi.fn() }))
import { subscribeFFmpegLog, removeFFmpegLog } from '../../src/lib/ffmpeg'
import type { FFmpeg } from '@ffmpeg/ffmpeg'
describe('shared FFmpeg log subscriptions', () => {
  it('removes exactly the registered handler and deduplicates callbacks', () => {
    const ff = { on: vi.fn(), off: vi.fn() }
    const callback = vi.fn()
    const unsubscribe = subscribeFFmpegLog(ff as unknown as FFmpeg, callback)
    subscribeFFmpegLog(ff as unknown as FFmpeg, callback)
    expect(ff.on).toHaveBeenCalledTimes(1)
    const handler = ff.on.mock.calls[0][1]
    handler({ message: 'progress' }); expect(callback).toHaveBeenCalledWith('progress')
    unsubscribe()
    expect(ff.off).toHaveBeenCalledWith('log', handler)
    removeFFmpegLog(ff as unknown as FFmpeg, callback)
    expect(ff.off).toHaveBeenCalledTimes(1)
  })
})
