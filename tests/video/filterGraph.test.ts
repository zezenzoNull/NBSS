import { describe, expect, it } from 'vitest'
import { buildFFmpegArgs, buildFilterGraph, parseFFmpegTime } from '../../src/features/video/engine/filterGraph'
import { PRESETS } from '../../src/features/video/presets'
import { clip } from './helpers'
const clips = [clip(), clip({ width: 720, height: 1280, trimStartSec: 1, trimEndSec: 3 }), clip({ hasAudio: false, durationSec: 3 })]
describe('FFmpeg fallback graph', () => {
  it('normalizes mixed sources, trims, pads silent input, and concats paired tracks', () => {
    const graph = buildFilterGraph(clips, PRESETS.small)
    expect(graph.match(/setsar=1/g)).toHaveLength(3)
    expect(graph.match(/fps=30/g)).toHaveLength(3)
    expect(graph.match(/format=yuv420p/g)).toHaveLength(3)
    expect(graph).toContain('trim=start=1.000000:end=3.000000')
    expect(graph).toContain('aresample=48000:async=1:first_pts=0')
    expect(graph).toContain('anullsrc=r=48000:cl=stereo,atrim=duration=3.000000')
    expect(graph).toContain('[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[vout][aout]')
  })
  it('removes the audio track entirely and crops for cover', () => {
    const graph = buildFilterGraph(clips, { ...PRESETS.small, keepAudio: false, fit: 'cover' })
    expect(graph).not.toContain('a0'); expect(graph).not.toContain('anullsrc')
    expect(graph).toContain('crop=854:480')
    expect(graph).toContain('concat=n=3:v=1:a=0[vout]')
  })
  it('builds H.264/AAC fast-start MP4 arguments using mounted aliases', () => {
    const args = buildFFmpegArgs(clips, PRESETS.small)
    expect(args).toContain('/in/clip-2'); expect(args).toContain('libx264'); expect(args).toContain('aac')
    expect(args.slice(-3)).toEqual(['-movflags', '+faststart', '/swar-output.mp4'])
  })
  it('parses real FFmpeg log timestamps', () => {
    expect(parseFFmpegTime('frame= 300 time=01:02:03.45 bitrate=123')).toBe(3723.45)
    expect(parseFFmpegTime('time=N/A')).toBeNull()
  })
})
