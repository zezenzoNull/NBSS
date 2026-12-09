export interface ClipInfo {
  id: string; file: File; name: string; sizeBytes: number
  /** Width and height are display dimensions, AFTER rotation. */
  durationSec: number; width: number; height: number; rotation: 0 | 90 | 180 | 270
  fps: number | null; hasAudio: boolean; videoCodec: string | null; audioCodec: string | null
  thumbnailUrl: string | null; trimStartSec: number; trimEndSec: number | null; error?: string
}
/** 'original' copies the camera's compressed video untouched when all clips match (fastest), else falls back to Balanced. */
export type QualityPreset = 'original' | 'small' | 'balanced' | 'high' | 'custom'
export interface JoinSettings {
  preset: QualityPreset; maxHeight: number; videoBitrate: number; fps: number
  keepAudio: boolean; audioBitrate: number; fit: 'contain' | 'cover'
}
export interface JoinProgress {
  phase: 'preparing' | 'encoding' | 'finalizing'; clipIndex: number; fraction: number
  clipFraction?: number; etaSec?: number
}
export type EngineId = 'webcodecs' | 'ffmpeg' | 'native'
/** Transfer a handle, never a FileSystemWritableFileStream, across the worker boundary. */
export type SinkDestination = { kind: 'file'; handle: FileSystemFileHandle }
  | { kind: 'opfs'; name: string } | { kind: 'buffer' }
export interface OutputSink {
  destination: SinkDestination
  /** Engine hands the result back without changing the contract's Promise<void>. */
  complete: (result: { blob?: Blob; handle?: FileSystemFileHandle; tempName?: string }) => Promise<void>
}
export interface JoinOptions {
  onProgress: (p: JoinProgress) => void; signal: AbortSignal
  /** Non-fatal problems the user should know about (e.g. a clip's audio had to be replaced). */
  onNotice?: (message: string) => void
}
export interface VideoEngine {
  id: EngineId
  isSupported(): Promise<boolean>
  probe(file: File): Promise<ClipInfo>
  join(clips: ClipInfo[], settings: JoinSettings, out: OutputSink, opts: JoinOptions): Promise<void>
}
export const clipDuration = (c: ClipInfo) => Math.max(0, (c.trimEndSec ?? c.durationSec) - c.trimStartSec)
export const usableClips = (clips: ClipInfo[]) => clips.filter(c => !c.error && clipDuration(c) > 0)
export function emptyClip(file: File): ClipInfo {
  return { id: crypto.randomUUID(), file, name: file.name, sizeBytes: file.size, durationSec: 0,
    width: 0, height: 0, rotation: 0, fps: null, hasAudio: false, videoCodec: null, audioCodec: null,
    thumbnailUrl: null, trimStartSec: 0, trimEndSec: null }
}
