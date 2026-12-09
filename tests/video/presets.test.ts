import { describe, expect, it } from 'vitest'
import { PRESETS, estimateOutputBytes, validateSettings } from '../../src/features/video/presets'
import { clipDuration, usableClips } from '../../src/features/video/types'
import { clip } from './helpers'
describe('video presets and estimates', () => {
  it('uses the specified bitrate and resolution ladder', () => {
    expect([PRESETS.original, PRESETS.balanced].map(s => [s.maxHeight, s.videoBitrate, s.audioBitrate])).toEqual([[720, 2_500_000, 128_000], [720, 2_500_000, 128_000]])
    expect([PRESETS.small, PRESETS.balanced, PRESETS.high].map(s => [s.maxHeight, s.videoBitrate, s.audioBitrate])).toEqual([
      [480, 1_000_000, 96_000], [720, 2_500_000, 128_000], [1080, 5_000_000, 160_000],
    ])
    Object.values(PRESETS).forEach(s => expect(() => validateSettings(s)).not.toThrow())
  })
  it('includes audio only when enabled, plus 2% container overhead', () => {
    expect(estimateOutputBytes(PRESETS.small, 100)).toBe(13_974_000)
    expect(estimateOutputBytes({ ...PRESETS.small, keepAudio: false }, 100)).toBe(12_750_000)
    expect(estimateOutputBytes(PRESETS.small, -1)).toBe(0)
  })
  it('validates custom bounds instead of forwarding invalid encoder options', () => {
    for (const changes of [{ maxHeight: 359 }, { fps: 29 }, { videoBitrate: NaN }, { videoBitrate: 13e6 }, { audioBitrate: 63e3 }]) {
      expect(() => validateSettings({ ...PRESETS.small, ...changes })).toThrow()
    }
  })
  it('excludes corrupt and empty trims from output', () => {
    expect(clipDuration(clip({ trimStartSec: 1, trimEndSec: 3 }))).toBe(2)
    expect(usableClips([clip(), clip({ error: 'corrupt' }), clip({ trimStartSec: 4 })])).toHaveLength(1)
  })
})
