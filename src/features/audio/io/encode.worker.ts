import { mixChannels } from '../dsp/channels'
import { encodeWav } from './wav'
import type { WavDepth } from './wav'
import { resample } from '../dsp/resample'
import type { AudioData } from '../dsp/types'
export interface EncodeRequest { audio: AudioData; sampleRate: number; depth: WavDepth; mono: boolean; stereo?: boolean; dither?: boolean }
export type EncodeResponse = { type: 'progress'; fraction: number; stage: string } | { type: 'encoded'; bytes: Uint8Array<ArrayBuffer> } | { type: 'error'; message: string }
const scope = globalThis as unknown as { onmessage: ((e: MessageEvent<EncodeRequest>) => void) | null; postMessage: (v: EncodeResponse, transfer?: Transferable[]) => void }
scope.onmessage = ({ data: s }) => {
  try {
    let a = s.audio
    const control = { onProgress: (fraction: number, stage: string) => scope.postMessage({ type: 'progress', fraction, stage }) }
    if (a.channels.length > 2 && (s.mono || s.stereo)) a = mixChannels(a, s.mono ? 1 : 2)
    if (s.mono && a.channels.length === 2) { const l = a.channels[0], r = a.channels[1]; for (let i = 0; i < l.length; i++) l[i] = (l[i] + r[i]) / 2; a = { ...a, channels: [l] } }
    if (s.sampleRate !== a.sampleRate) a = resample(a, s.sampleRate, control)
    const bytes = encodeWav(a, s.depth, s.dither === false ? () => 0.5 : Math.random, control); scope.postMessage({ type: 'encoded', bytes }, [bytes.buffer])
  } catch (e) { scope.postMessage({ type: 'error', message: e instanceof Error ? e.message : 'Audio encoding failed.' }) }
}
