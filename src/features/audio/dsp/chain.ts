import { analyze } from './analysis'
import { removeDC } from './dc'
import { removeHum } from './hum'
import { declick } from './declick'
import { declip, clippedRuns } from './declip'
import { denoise } from './denoise'
import { equalize } from './eq'
import { compress } from './dynamics'
import { normalizeLoudness } from './loudness'
import { limitTruePeak } from './limiter'
import { correctStereo } from './stereo'
import { trimSilence } from './silence'
import { extendBandwidth } from './bwe'
import { dbToGain, validateAudio } from './types'
import type { AudioData, ProcessingControl, RestorationSettings, RestoreResult, StepLog } from './types'
export function restore(input: AudioData, s: RestorationSettings, onProgress?: (p: number, stage: string) => void, control?: ProcessingControl): RestoreResult {
  validateAudio(input)
  let a: AudioData = { sampleRate: input.sampleRate, channels: input.channels.map(x => x.slice()) }
  const warnings: string[] = [], log: StepLog[] = [], stages: [string, boolean, () => string][] = [
    ['declip', s.declip.enabled, () => {
      let runs = 0, skipped = 0; const headroom = dbToGain(-3)
      // Detect the original flat level before gain; preserve it after applying headroom.
      let clippedSamples = 0
      a.channels = a.channels.map(x => { const automatic = s.declip.threshold >= 0.998, gaps = clippedRuns(x, automatic ? undefined : s.declip.threshold); let level = gaps.length && automatic ? Infinity : s.declip.threshold; for (const g of gaps) { if (automatic) level = Math.min(level, Math.abs(x[g.start]) * 0.999); clippedSamples += g.end - g.start }; for (let i = 0; i < x.length; i++) x[i] *= headroom; const r = declip(x, a.sampleRate, level * headroom, control); runs += r.repaired; skipped += r.skipped; return r.audio })
      if (skipped) warnings.push(`${skipped} long or boundary clipped runs were left alone.`)
      warnings.push(`${clippedSamples / (a.channels[0].length * a.channels.length) > 0.01 ? 'Severe clipping: reconstruction is approximate.' : 'Clipping reconstruction is approximate;'} lost peaks cannot be known exactly.`)
      return `${runs} clipped runs repaired after −3 dB headroom`
    }],
    ['declick', s.declick.enabled, () => { let count = 0; a.channels = a.channels.map(x => { const r = declick(x, a.sampleRate, s.declick.sensitivity, control); count += r.repaired; return r.audio }); return `${count} isolated click runs repaired` }],
    ['dc', s.dc.enabled, () => { removeDC(a); return '5 Hz DC high-pass' }],
    ['hum', s.hum.enabled, () => `${removeHum(a, s.hum.baseHz, s.hum.harmonics, s.hum.q).map(h => h * s.hum.baseHz).join(', ') || 'No confirmed'} Hz notches`],
    ['denoise', s.denoise.enabled, () => { a = denoise(a, s.denoise, s.preset, control); if (s.denoise.reductionDb > 10) warnings.push('Heavy noise: strong reduction may sound watery; try Balanced.'); return `Spectral gain floor −${s.denoise.reductionDb.toFixed(1)} dB; vocal band protected` }],
    ['eq', s.eq.enabled, () => { equalize(a, s.eq); return `${s.eq.lowCutHz.toFixed(0)} Hz low cut; ${(s.eq.highCutHz / 1000).toFixed(1)} kHz high cut` }],
    ['dynamics', s.dynamics.enabled, () => { compress(a, s.dynamics.ratio, s.dynamics.thresholdDb); return `Gentle ${s.dynamics.ratio.toFixed(2)}:1 RMS compression` }],
    ['stereo', s.stereo.enabled, () => { correctStereo(a, s.stereo.balance, s.stereo.foldToMono); return s.stereo.foldToMono ? 'Mono preserved; stereo channels are identical' : 'Channel balance checked' }],
    ['trimSilence', s.trimSilence.enabled, () => { const r = trimSilence(a, s.trimSilence.thresholdDb, s.trimSilence.keepSec); a = r.audio; return `Removed start ${r.removedStartSec.toFixed(6)} s; 10 ms boundary fades` }],
    ['bandwidthExtension', s.bandwidthExtension.enabled, () => { const report = analyze(a, control); extendBandwidth(a, report.bandwidthHz, s.bandwidthExtension.amount); warnings.push('Bandwidth extension adds synthetic content that was not in the original recording.'); return 'Synthetic harmonic excitation' }],
    ['loudness', s.loudness.enabled, () => `Gain applied ${normalizeLoudness(a, s.loudness.targetLufs).toFixed(2)} dB toward ${s.loudness.targetLufs} LUFS`],
    ['limiter', true, () => `True-peak safety ceiling ${s.loudness.truePeakDbtp} dBTP; final safety gain ${limitTruePeak(a, s.loudness.truePeakDbtp, control).toFixed(2)} dB`],
  ]
  for (let i = 0; i < stages.length; i++) { const [module, enabled, fn] = stages[i]; control?.checkpoint?.(); onProgress?.(i / stages.length, module); if (!enabled) continue; const start = performance.now(), note = fn(); log.push({ module, ms: performance.now() - start, note }) }
  onProgress?.(1, 'Complete'); return { audio: a, warnings, log }
}
