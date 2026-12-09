import { analyze, restore, integratedLoudness, spectralSummary, peakEnvelope } from '../dsp'
import type { AudioData } from '../dsp/types'
import type { AudioRequest, AudioResponse, AudioVisuals } from './protocol'
const scope = globalThis as unknown as { onmessage: ((e: MessageEvent<AudioRequest>) => void) | null; postMessage: (v: AudioResponse, transfer?: Transferable[]) => void }
let original: AudioData | undefined, busy = false, cancelled = false
const checkpoint = () => { if (cancelled) throw new Error('Cancelled') }
function visuals(a: AudioData): AudioVisuals { const s = spectralSummary(a, { checkpoint }); return { envelope: peakEnvelope(a), spectrum: s.average, noise: s.noise, fftSize: s.size } }
scope.onmessage = ({ data: m }) => {
  if (m.type === 'cancel') { cancelled = true; scope.postMessage({ id: m.id, type: 'cancelled' }); return }
  if (busy) { scope.postMessage({ id: m.id, type: 'error', message: 'Another audio operation is still running.' }); return }
  busy = true; cancelled = false
  try {
    if (m.type === 'analyze') {
      scope.postMessage({ id: m.id, type: 'progress', stage: 'Analysing recording', fraction: 0 })
      original = m.audio
      const report = analyze(original, { checkpoint, onProgress: (fraction, stage) => scope.postMessage({ id: m.id, type: 'progress', fraction: fraction * 0.9, stage }) }), v = visuals(original)
      // Preserve a worker-owned source; return transferred source buffers for playback.
      const audio = { sampleRate: original.sampleRate, channels: original.channels.map(c => c.slice()) }
      scope.postMessage({ id: m.id, type: 'analyzed', result: { audio, report, visuals: v } }, [...audio.channels.map(c => c.buffer as ArrayBuffer), v.envelope.buffer as ArrayBuffer, v.spectrum.buffer as ArrayBuffer, v.noise.buffer as ArrayBuffer])
    } else {
      if (!original) throw new Error('Import a recording before restoring it.')
      const result = restore(original, m.settings, (fraction, stage) => scope.postMessage({ id: m.id, type: 'progress', stage, fraction: fraction * 0.9 }), { checkpoint })
      scope.postMessage({ id: m.id, type: 'progress', fraction: 0.9, stage: 'Building comparison views' })
      const v = visuals(result.audio), lufs = integratedLoudness(result.audio), trimLog = result.log.find(l => l.module === 'trimSilence'), trimStartSec = Number(trimLog?.note.match(/Removed start ([\d.]+)/)?.[1] ?? 0)
      scope.postMessage({ id: m.id, type: 'restored', result: { ...result, visuals: v, integratedLufs: lufs, trimStartSec } }, [...result.audio.channels.map(c => c.buffer as ArrayBuffer), v.envelope.buffer as ArrayBuffer, v.spectrum.buffer as ArrayBuffer, v.noise.buffer as ArrayBuffer])
    }
  } catch (e) { scope.postMessage({ id: m.id, type: 'error', message: e instanceof Error ? e.message : 'Audio processing failed.' }) }
  finally { busy = false }
}
