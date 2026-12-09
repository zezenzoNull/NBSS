import type { AnalysisReport, AudioData, RestorationSettings, RestoreResult } from '../dsp/types'
export interface AudioVisuals { envelope: Float32Array; spectrum: Float32Array; noise: Float32Array; fftSize: number }
export interface AnalyzedAudio { audio: AudioData; report: AnalysisReport; visuals: AudioVisuals }
export interface RestoredAudio extends RestoreResult { visuals: AudioVisuals; integratedLufs: number; trimStartSec: number }
export type AudioRequest = { id: number; type: 'analyze'; audio: AudioData } | { id: number; type: 'restore'; settings: RestorationSettings } | { id: number; type: 'cancel' }
export type AudioResponse = { id: number; type: 'progress'; stage: string; fraction: number } | { id: number; type: 'analyzed'; result: AnalyzedAudio } | { id: number; type: 'restored'; result: RestoredAudio } | { id: number; type: 'cancelled' } | { id: number; type: 'error'; message: string }
