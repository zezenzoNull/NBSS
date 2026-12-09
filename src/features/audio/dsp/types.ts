export interface AudioData { sampleRate: number; channels: Float32Array[] }
export type IssueKind = 'hiss' | 'hum' | 'clicks' | 'clipping' | 'dc' | 'imbalance' | 'lowLevel' | 'bandLimited' | 'pseudoStereo' | 'silencePadding'
export interface Issue { kind: IssueKind; severity: 0 | 1 | 2 | 3; detail: string }
export interface AnalysisReport {
  durationSec: number; sampleRate: number; channelCount: number; isEffectivelyMono: boolean
  noiseFloorDb: number; snrEstimateDb: number; hum: { baseHz: 50 | 60; strengthDb: number } | null
  clicksPerMinute: number; clippedRatio: number; bandwidthHz: number; dcOffset: number[]
  integratedLufs: number; truePeakDbtp: number; balanceDb: number
  leadingSilenceSec: number; trailingSilenceSec: number; issues: Issue[]
}
export type Preset = 'gentle' | 'balanced' | 'strong'
export interface RestorationSettings {
  preset: Preset; intensity: number
  dc: { enabled: boolean }
  hum: { enabled: boolean; baseHz: 50 | 60; harmonics: number; q: number }
  declick: { enabled: boolean; sensitivity: number }
  declip: { enabled: boolean; threshold: number }
  denoise: { enabled: boolean; reductionDb: number; smoothing: number; profile?: Float32Array }
  eq: { enabled: boolean; lowCutHz: number; highCutHz: number; warmthDb: number; presenceDb: number }
  dynamics: { enabled: boolean; ratio: number; thresholdDb: number }
  loudness: { enabled: boolean; targetLufs: number; truePeakDbtp: number }
  stereo: { enabled: boolean; balance: boolean; foldToMono: boolean }
  trimSilence: { enabled: boolean; thresholdDb: number; keepSec: number }
  bandwidthExtension: { enabled: boolean; amount: number }
}
export interface StepLog { module: string; ms: number; note: string }
export interface RestoreResult { audio: AudioData; warnings: string[]; log: StepLog[] }
export interface ProcessingControl { checkpoint?: () => void; onProgress?: (fraction: number, stage: string) => void }
export const dbToGain = (db: number) => 10 ** (db / 20)
export const gainToDb = (gain: number) => gain > 0 ? 20 * Math.log10(gain) : -Infinity
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
export function validateAudio(a: AudioData): void {
  if (!Number.isFinite(a.sampleRate) || a.sampleRate < 8000 || a.sampleRate > 384000 || !a.channels.length || a.channels.length > 32 || !a.channels[0].length) throw new Error('Please use a non-empty recording with 1–32 channels at 8–384 kHz.')
  for (const ch of a.channels) {
    if (ch.length !== a.channels[0].length) throw new Error('The recording has mismatched channel lengths.')
    for (let i = 0; i < ch.length; i++) if (!Number.isFinite(ch[i])) throw new Error('The recording contains invalid audio samples.')
  }
}
