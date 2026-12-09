import type { ClipInfo, JoinProgress, JoinSettings, SinkDestination } from '../types'

export type WorkerRequest = { type: 'probe'; file: File } | { type: 'support'; settings: JoinSettings; width: number; height: number }
  | { type: 'join'; clips: ClipInfo[]; settings: JoinSettings; destination: SinkDestination } | { type: 'cancel' }
  // Main-thread audio decode result (fallback for browsers whose WebCodecs AudioDecoder fails, e.g. iOS WebKit)
  | { type: 'decodedAudio'; requestId: number; sampleRate?: number; channels?: Float32Array[]; error?: string }
export type WorkerResponse = { type: 'probe'; info: ClipInfo; thumbnail?: Blob }
  | { type: 'support'; supported: boolean } | { type: 'progress'; progress: JoinProgress }
  | { type: 'done'; buffer?: ArrayBuffer }
  | { type: 'decodeAudio'; requestId: number; file: File } | { type: 'notice'; message: string } | { type: 'error'; message: string; aborted: boolean }
