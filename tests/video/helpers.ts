import type { ClipInfo } from '../../src/features/video/types'
export function clip(overrides: Partial<ClipInfo> = {}): ClipInfo {
  return { id: 'test', file: {} as File, name: 'clip.mp4', sizeBytes: 100, durationSec: 4,
    width: 1280, height: 720, rotation: 0, fps: 30, hasAudio: true, videoCodec: 'avc', audioCodec: 'aac',
    thumbnailUrl: null, trimStartSec: 0, trimEndSec: null, ...overrides }
}
