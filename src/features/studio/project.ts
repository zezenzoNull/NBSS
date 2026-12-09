import type { AudioData, Preset } from '../audio/dsp/types'

/** All edit coordinates are integer samples in the render BEFORE that edit. */
export interface SampleRange {
  start: number
  end: number
}
export interface Annotation extends SampleRange { id: string; name: string }
export interface SourceRef {
  bitDepth?: number
  float?: boolean
  opfsPath?: string
  idbKey?: string
  sampleRate: number
  channels: number
  durationSec: number
  frames: number
  fileName: string
}
export interface EqBand {
  type: 'lowShelf' | 'peak' | 'highShelf'
  hz: number
  db: number
  q: number
}
export type EffectOp = SampleRange & { enabledChannels?: number[] } &
  (
    | { type: 'fade'; direction: 'in' | 'out'; shape: 'linear' | 'log' | 's' }
    | { type: 'gain'; db: number }
    | { type: 'normalize'; mode: 'peak' | 'lufs'; target: number }
    | { type: 'eq'; bands: EqBand[]; highpass: number; lowpass: number }
    | { type: 'filter'; kind: 'highpass' | 'lowpass'; hz: number; q: number }
    | {
        type: 'compress'
        threshold: number
        ratio: number
        attack: number
        release: number
        makeup: number
        knee: number
      }
    | { type: 'limit'; ceiling: number }
    | {
        type: 'denoise'
        profile: number[]
        profileRate: number
        amount: number
        sensitivity: number
        smoothing: number
        residual: boolean
        attackMs?: number
        releaseMs?: number
      }
    | { type: 'declick'; sensitivity: number; maxMs?: number; crackle?: number }
    | { type: 'declip'; threshold: number }
    | { type: 'dehum'; base: 0 | 50 | 60; harmonics: number; q: number }
    | { type: 'dehiss'; amount: number }
    | { type: 'autoTrim'; threshold: number; keepMs: number; trimStart?: number }
    | { type: 'repair'; mode: 'other' | 'interpolate' | 'replace'; channel: number }
    | { type: 'dc' }
    | { type: 'silence' }
    | { type: 'spectralAttenuate'; lowHz: number; highHz: number; db: number; fftSize: number }
    | { type: 'spectralRepair'; lowHz: number; highHz: number; fftSize: number }
    | {
        type: 'channelOp'
        action: 'swap' | 'monoMix' | 'balance' | 'gainL' | 'gainR' | 'invert' | 'keepL' | 'keepR' | 'stereo' | 'extract' | 'mixStereo' | 'mixMono'
        indices?: number[]
        value: number
      }
    | { type: 'timeStretch'; factor: number }
    | { type: 'pitchShift'; semitones: number }
    | { type: 'reverse' }
    | { type: 'autoRestore'; preset: Preset; intensity: number; vinyl?: boolean }
  )
export type EditOp =
  | EffectOp
  | (SampleRange & { type: 'cut'; boundaryFade?: boolean })
  | (SampleRange & { type: 'delete'; boundaryFade?: boolean })
  | (SampleRange & { type: 'crop'; boundaryFade?: boolean })
  | (SampleRange & { type: 'paste'; clip: SourceRef; boundaryFade?: boolean })
  | { type: 'insertSilence'; start: number; frames: number; boundaryFade?: boolean }
export interface Project {
  version: 1
  id: string
  name: string
  source: SourceRef
  ops: EditOp[]
  cursor: number
  enabledChannels?: number[]
  annotations?: Annotation[]
  selectionHistory?: { before: SampleRange; after: SampleRange; annotationsBefore?: Annotation[]; annotationsAfter?: Annotation[] }[]
  selection: SampleRange
  view: {
    start: number
    end: number
    scale: 'db' | 'linear'
    spectrogram: boolean
    waveColor?: string
    paperColor?: string
  }
  noiseProfile?: { power: number[]; sampleRate: number }
  updatedAt: number
}
export function createProject(source: SourceRef): Project {
  return {
    version: 1,
    id: crypto.randomUUID(),
    name: source.fileName,
    source,
    ops: [],
    cursor: 0,
    selection: { start: 0, end: 0 },
    view: { start: 0, end: source.frames, scale: 'linear', spectrogram: false },
    updatedAt: Date.now(),
  }
}
export function addOp(project: Project, op: EditOp): Project {
  return {
    ...project,
    ops: [...project.ops.slice(0, project.cursor), op],
    cursor: project.cursor + 1,
    selectionHistory: [
      ...(project.selectionHistory ?? project.ops.map((o) => ({
        before: { start: o.start, end: 'end' in o ? o.end : o.start },
        after: { start: o.start, end: 'end' in o ? o.end : o.start },
      }))).slice(0, project.cursor),
      { before: { ...project.selection }, after: { ...project.selection }, annotationsBefore: project.annotations, annotationsAfter: project.annotations },
    ],
    updatedAt: Date.now(),
  }
}
export function opName(op: EditOp): string {
  const names: Record<EditOp['type'], string> = {
    cut: 'Cut',
    paste: 'Paste',
    delete: 'Delete',
    crop: 'Trim / Crop',
    insertSilence: 'Insert Silence',
    fade: 'Fade',
    gain: 'Volume',
    normalize: 'Normalize',
    eq: 'Parametric EQ',
    filter: 'Filter',
    compress: 'Compressor',
    limit: 'Limiter',
    denoise: 'Noise Reduction',
    declick: 'Click and Crackle Removal',
    declip: 'Clipped Peak Restoration',
    dehum: 'Hum Removal',
    dehiss: 'DeHiss',
    autoTrim: 'Auto Trim / Crop',
    repair: 'Repair',
    dc: 'DC Offset Removal',
    silence: 'Silence',
    spectralAttenuate: 'Spectral Attenuation',
    spectralRepair: 'Spectral Repair',
    channelOp: 'Channel Converter',
    timeStretch: 'Time Stretch',
    pitchShift: 'Pitch Shift',
    reverse: 'Reverse',
    autoRestore: 'Auto Restore',
  }
  return names[op.type] + (op.type === 'fade' ? ` ${op.direction}` : '')
}
export function serializeProject(project: Project): string {
  return JSON.stringify(project)
}
export function parseProject(json: string): Project {
  const p = JSON.parse(json) as Project
  if (
    !p ||
    p.version !== 1 ||
    typeof p.id !== 'string' ||
    typeof p.name !== 'string' ||
    !p.source ||
    !Array.isArray(p.ops) ||
    !Number.isInteger(p.cursor) ||
    p.cursor < 0 ||
    p.cursor > p.ops.length ||
    !Number.isFinite(p.source.sampleRate) ||
    !Number.isInteger(p.source.frames) ||
    p.source.frames < 1 ||
    p.source.sampleRate < 8000 ||
    p.source.sampleRate > 384000 ||
    (!Number.isInteger(p.source.channels) || p.source.channels < 1 || p.source.channels > 32) ||
    !p.selection ||
    !p.view ||
    !Number.isInteger(p.selection.start) ||
    !Number.isInteger(p.selection.end) ||
    p.selection.start < 0 ||
    p.selection.end < p.selection.start ||
    !Number.isFinite(p.view.start) ||
    !Number.isFinite(p.view.end) ||
    p.view.start < 0 ||
    p.view.end < p.view.start ||
    (!p.source.opfsPath && !p.source.idbKey)
  )
    throw new Error('Invalid NeeruAI project or unsupported version.')
  const finite = (value: unknown): boolean =>
    typeof value === 'number'
      ? Number.isFinite(value)
      : Array.isArray(value)
      ? value.every(finite)
      : value !== null && typeof value === 'object'
      ? Object.values(value).every(finite)
      : true
  if (!finite(p)) throw new Error('Project contains non-finite parameters.')
  const types = new Set([
    'cut',
    'paste',
    'delete',
    'crop',
    'insertSilence',
    'fade',
    'gain',
    'normalize',
    'eq',
    'filter',
    'compress',
    'limit',
    'denoise',
    'declick',
    'declip',
    'dehum',
    'dehiss',
    'autoTrim',
    'repair',
    'dc',
    'silence',
    'spectralAttenuate',
    'spectralRepair',
    'channelOp',
    'timeStretch',
    'pitchShift',
    'reverse',
    'autoRestore',
  ])
  for (const op of p.ops) {
    if (
      !types.has(op.type) ||
      !Number.isInteger(op.start) ||
      op.start < 0 ||
      ('end' in op && (!Number.isInteger(op.end) || op.end < op.start))
    )
      throw new Error('Invalid edit coordinates.')
  }
  return p
}
export const cloneAudio = (a: AudioData): AudioData => ({
  sampleRate: a.sampleRate,
  channels: a.channels.map((c) => c.slice()),
})
export function audioSlice(a: AudioData, start: number, end: number): AudioData {
  return { sampleRate: a.sampleRate, channels: a.channels.map((c) => c.slice(start, end)) }
}
