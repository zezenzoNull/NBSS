import type { ClipInfo, JoinProgress, JoinSettings, SinkDestination } from '../types'

export type WorkerRequest = { type: 'probe'; file: File } | { type: 'support'; settings: JoinSettings; width: number; height: number }
  | { type: 'join'; clips: ClipInfo[]; settings: JoinSettings; destination: SinkDestination } | { type: 'cancel' }
export type WorkerResponse = { type: 'probe'; info: ClipInfo; thumbnail?: Blob }
  | { type: 'support'; supported: boolean } | { type: 'progress'; progress: JoinProgress }
  | { type: 'done'; buffer?: ArrayBuffer } | { type: 'error'; message: string; aborted: boolean }
