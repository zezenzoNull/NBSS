import type { LoudnessPoint, statistics } from '../audio/dsp/studioTools'
import type { AudioData } from '../audio/dsp/types'
import type { EditOp, Project, SourceRef } from './project'
import type { SpectrogramOptions, SpectrogramTile } from './visuals'
export interface RenderResult {
  monitor?: AudioData
  peak: number
  audio: AudioData
  overview: Float32Array[]
  spectrum: Float32Array
}
export interface Requests {
  init: { audio: AudioData; name: string; format?: { bitDepth: number; float: boolean } }
  merge: { files: AudioData[]; name: string }
  retainClip: { clip: SourceRef }
  trimBounds: { threshold: number; keepMs: number }
  statistics: { start: number; end: number }
  loudness: Record<string, never>
  find: { from: number; kind: 'clipping' | 'glitch' }
  render: { project: Project }
  copy: { start: number; end: number }
  preview: { op: EditOp }
  profile: { start: number; end: number }
  peaks: { start: number; end: number; width: number }
  spectrum: { start: number; end: number }
  spectrogram: SpectrogramOptions
  chain: { audio: AudioData; ops: EditOp[] }
}
export interface Results {
  init: { project: Project; result: RenderResult }
  render: RenderResult
  merge: { project: Project; result: RenderResult }
  retainClip: SourceRef
  trimBounds: { start: number; end: number }
  statistics: ReturnType<typeof statistics>
  loudness: LoudnessPoint[]
  find: { start: number; end: number } | undefined
  copy: SourceRef
  preview: { wet: AudioData; dry: AudioData; wetMonitor?: AudioData; dryMonitor?: AudioData }
  profile: number[]
  peaks: Float32Array[]
  spectrum: Float32Array
  spectrogram: SpectrogramTile
  chain: AudioData
}
export type Request = {
  [K in keyof Requests]: { id: number; type: K; data: Requests[K] }
}[keyof Requests]
export type Response =
  | { id: number; type: 'result'; data: Results[keyof Results] }
  | { id: number; type: 'error'; message: string }
  | { id: number; type: 'progress'; fraction: number; stage: string }
