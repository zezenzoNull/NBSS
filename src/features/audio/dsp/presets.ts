import { clamp } from './types'
import type { AnalysisReport, Preset, RestorationSettings } from './types'
export function buildSettings(preset: Preset, report: AnalysisReport, intensity = 0.65): RestorationSettings {
  const i = clamp(intensity, 0, 1), strength = preset === 'gentle' ? 0 : preset === 'balanced' ? 1 : 2, maxReduction = [6, 10, 16][strength], bandwidth = report.bandwidthHz || report.sampleRate * 0.45
  return {
    preset, intensity: i,
    dc: { enabled: i > 0 && report.dcOffset.some(v => Math.abs(v) > 0.001) },
    hum: { enabled: i > 0 && report.hum !== null, baseHz: report.hum?.baseHz ?? 50, harmonics: 8, q: 60 - 20 * i },
    declick: { enabled: i > 0 && report.clicksPerMinute > 0, sensitivity: clamp(i * (0.3 + report.clicksPerMinute / 120) + strength * 0.08, 0.05, 0.9) },
    declip: { enabled: i > 0 && report.clippedRatio > 0.00001, threshold: 0.999 },
    denoise: { enabled: i > 0 && report.snrEstimateDb < 30, reductionDb: maxReduction * i * clamp((35 - report.snrEstimateDb) / 20, 0.25, 1), smoothing: 0.85 },
    eq: { enabled: i > 0, lowCutHz: 25 + 10 * i, highCutHz: Math.min(report.sampleRate * 0.46, Math.max(bandwidth < 5000 ? bandwidth * 1.2 : 6000, bandwidth * 1.12)), warmthDb: [0, 0.4, 0.8][strength] * i, presenceDb: strength === 2 ? 0.5 * i : 0 },
    dynamics: { enabled: strength > 0 && i > 0, ratio: 1 + [0, 0.5, 1][strength] * i, thresholdDb: -18 },
    loudness: { enabled: i > 0, targetLufs: -16, truePeakDbtp: -1 },
    stereo: { enabled: i > 0, balance: Math.abs(report.balanceDb) > 1, foldToMono: report.isEffectivelyMono },
    trimSilence: { enabled: false, thresholdDb: -55, keepSec: 0.15 },
    bandwidthExtension: { enabled: false, amount: 0.2 * i },
  }
}
