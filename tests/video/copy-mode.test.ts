import { buildConcatList, buildCopyArgs, buildFFmpegArgs, canStreamCopy } from '../../src/features/video/engine/filterGraph'
import { PRESETS, estimateOutputBytes } from '../../src/features/video/presets'
import { emptyClip, type ClipInfo } from '../../src/features/video/types'

const clip = (over: Partial<ClipInfo> = {}): ClipInfo => ({ ...emptyClip(new File([], 'a.mp4')), durationSec: 10, width: 1920, height: 1080,
  fps: 30, videoCodec: 'avc', audioCodec: 'aac', hasAudio: true, ...over })

describe('Original (no re-compression) mode', () => {
  it('copies only clips with identical stream layouts', () => {
    expect(canStreamCopy([clip(), clip(), clip()], true)).toBe(true)
    expect(canStreamCopy([clip(), clip({ width: 1280, height: 720 })], true)).toBe(false)
    expect(canStreamCopy([clip(), clip({ videoCodec: 'hevc' })], true)).toBe(false)
    expect(canStreamCopy([clip(), clip({ rotation: 90 })], true)).toBe(false)
    expect(canStreamCopy([clip(), clip({ fps: 60 })], true)).toBe(false)
    expect(canStreamCopy([clip(), clip({ hasAudio: false, audioCodec: null })], true)).toBe(false)
    expect(canStreamCopy([clip(), clip({ hasAudio: false, audioCodec: null })], false)).toBe(true)
  })
  it('writes trims as concat in/out points', () => {
    const list = buildConcatList([clip(), clip({ trimStartSec: 1.5, trimEndSec: 8 })], '/in')
    expect(list.split('\n')).toEqual(['ffconcat version 1.0', "file '/in/clip-0'", "file '/in/clip-1'",
      'inpoint 1.500000', 'outpoint 8.000000', ''])
  })
  it('copies video, re-encodes only audio', () => {
    const args = buildCopyArgs('/list.txt', PRESETS.original, '/out.mp4')
    expect(args.join(' ')).toContain('-f concat -safe 0 -i /list.txt -map 0:v:0 -c:v copy')
    expect(args).toContain('aac'); expect(args).not.toContain('libx264')
    expect(buildCopyArgs('/l', { ...PRESETS.original, keepAudio: false }, '/o')).toContain('-an')
  })
  it('estimates output as the source size', () => {
    expect(estimateOutputBytes(PRESETS.original, 60, 100_000_000)).toBe(101_000_000)
    expect(estimateOutputBytes(PRESETS.balanced, 60, 100_000_000)).toBeLessThan(30_000_000)
  })
  it('uses faster x264 presets for weak devices', () => {
    expect(buildFFmpegArgs([clip()], PRESETS.small)).toContain('ultrafast')
    expect(buildFFmpegArgs([clip()], PRESETS.balanced)).toContain('superfast')
  })
})
