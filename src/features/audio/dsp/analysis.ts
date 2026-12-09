import { detectClicks } from './declick'
import { clippedRuns } from './declip'
import { detectHumHarmonics, goertzel } from './hum'
import { integratedLoudness } from './loudness'
import { truePeak } from './resample'
import { spectralSummary } from './spectra'
import { stereoStats } from './stereo'
import { silenceBounds } from './silence'
import { gainToDb, validateAudio } from './types'
import type { AnalysisReport, AudioData, Issue, ProcessingControl } from './types'
export function analyze(a: AudioData, control?: ProcessingControl): AnalysisReport {
  validateAudio(a); control?.checkpoint?.(); control?.onProgress?.(0, 'Measuring spectrum and noise')
  const n = a.channels[0].length, durationSec = n / a.sampleRate, spectral = spectralSummary(a, control), stereo = stereoStats(a), bounds = silenceBounds(a)
  let power = 0, noise = 0, peakBin = 0, bandwidthHz = 0
  for (let k = 0; k < spectral.average.length; k++) { power += spectral.average[k]; noise += spectral.noise[k]; peakBin = Math.max(peakBin, spectral.average[k]) }
  for (let k = 0; k < spectral.average.length; k++) if (spectral.average[k] > peakBin * 10 ** -4.5 && spectral.average[k] > spectral.noise[k] * 4) bandwidthHz = k * a.sampleRate / spectral.size
  const snrEstimateDb = Math.max(0, Math.min(100, 10 * Math.log10(Math.max(1e-20, power - noise) / Math.max(1e-20, noise))))
  control?.onProgress?.(0.25, 'Checking mains hum')
  let hum: AnalysisReport['hum'] = null
  for (const baseHz of [50, 60] as const) {
    const found = detectHumHarmonics(a, baseHz)
    if (!found.includes(1)) continue
    const start = Math.max(0, Math.floor((n - a.sampleRate * 2) / 2)), center = goertzel(a.channels[0], a.sampleRate, baseHz, start), side = (goertzel(a.channels[0], a.sampleRate, baseHz - 7, start) + goertzel(a.channels[0], a.sampleRate, baseHz + 7, start)) / 2
    const strengthDb = 10 * Math.log10(center / Math.max(1e-20, side))
    if (!hum || strengthDb > hum.strengthDb) hum = { baseHz, strengthDb }
  }
  control?.onProgress?.(0.4, 'Checking clicks and clipped peaks')
  let clicks = 0, clipped = 0
  for (const x of a.channels) { clicks += detectClicks(x, a.sampleRate, 0.4, control).length; for (const gap of clippedRuns(x)) clipped += gap.end - gap.start }
  control?.onProgress?.(0.65, 'Measuring integrated loudness')
  const dcOffset = a.channels.map(x => { let mean = 0; for (const v of x) mean += v; return mean / n })
  const integratedLufs = integratedLoudness(a), noiseFloorDb = gainToDb(spectral.frameRms[Math.floor(spectral.frameRms.length * 0.1)] ?? 0), clippedRatio = clipped / (n * a.channels.length), clicksPerMinute = clicks / a.channels.length / Math.max(1 / 60, durationSec / 60)
  control?.onProgress?.(0.8, 'Measuring 4× true peak')
  const truePeakDbtp = gainToDb(truePeak(a.channels, control))
  const issues: Issue[] = [], add = (kind: Issue['kind'], severity: Issue['severity'], detail: string) => issues.push({ kind, severity, detail })
  if (snrEstimateDb < 28 && power > 1e-15) add('hiss', snrEstimateDb < 10 ? 3 : snrEstimateDb < 20 ? 2 : 1, `Estimated signal-to-noise ratio ${snrEstimateDb.toFixed(0)} dB. Noise estimate may include quiet music.`)
  if (hum) add('hum', 2, `${hum.baseHz} Hz mains-like tone detected. Only detected harmonics will be notched.`)
  if (clicksPerMinute > 0) add('clicks', clicksPerMinute > 30 ? 2 : 1, `About ${clicksPerMinute.toFixed(0)} isolated clicks per minute.`)
  if (clippedRatio > 0.00001) add('clipping', clippedRatio > 0.01 ? 3 : 1, `${(clippedRatio * 100).toFixed(2)}% of samples lie in flat peak runs; repairs are approximate.`)
  if (dcOffset.some(v => Math.abs(v) > 0.002)) add('dc', 1, 'A small electrical offset shifts the waveform away from zero.')
  if (Math.abs(stereo.balanceDb) > 1) add('imbalance', 1, `Left/right level difference ${stereo.balanceDb.toFixed(1)} dB.`)
  if (Number.isFinite(integratedLufs) && integratedLufs < -23) add('lowLevel', 1, 'The recording is quiet; loudness adjustment can make it easier to hear.')
  if (bandwidthHz > 0 && bandwidthHz < 8000) add('bandLimited', 1, `Most meaningful content ends near ${(bandwidthHz / 1000).toFixed(1)} kHz. Missing detail cannot be recovered by EQ.`)
  if (a.channels.length === 2 && stereo.correlation > 0.98) add('pseudoStereo', 1, 'The channels are nearly identical; this appears to be a mono recording.')
  if (bounds.start / a.sampleRate > 1 || (n - bounds.end) / a.sampleRate > 1) add('silencePadding', 1, 'There is silence at the beginning or end. Trimming is optional.')
  control?.onProgress?.(1, 'Analysis complete')
  return { durationSec, sampleRate: a.sampleRate, channelCount: a.channels.length, isEffectivelyMono: stereo.correlation > 0.98, noiseFloorDb, snrEstimateDb, hum, clicksPerMinute, clippedRatio, bandwidthHz, dcOffset, integratedLufs, truePeakDbtp, balanceDb: stereo.balanceDb, leadingSilenceSec: bounds.start / a.sampleRate, trailingSilenceSec: (n - bounds.end) / a.sampleRate, issues }
}
