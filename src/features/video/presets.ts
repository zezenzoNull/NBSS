import type { JoinSettings, QualityPreset } from './types'

export const PRESETS: Record<Exclude<QualityPreset, 'custom'>, JoinSettings> = {
  // Numbers are the Balanced fallback used when the clips cannot be copied as-is.
  original: { preset: 'original', maxHeight: 720, videoBitrate: 2_500_000, audioBitrate: 128_000, fps: 30, keepAudio: true, fit: 'contain' },
  small: { preset: 'small', maxHeight: 480, videoBitrate: 1_000_000, audioBitrate: 96_000, fps: 30, keepAudio: true, fit: 'contain' },
  balanced: { preset: 'balanced', maxHeight: 720, videoBitrate: 2_500_000, audioBitrate: 128_000, fps: 30, keepAudio: true, fit: 'contain' },
  high: { preset: 'high', maxHeight: 1080, videoBitrate: 5_000_000, audioBitrate: 160_000, fps: 30, keepAudio: true, fit: 'contain' },
}
export function estimateOutputBytes(settings: JoinSettings, durationSec: number, sourceBytes?: number): number {
  if (settings.preset === 'original' && sourceBytes !== undefined) return Math.ceil(sourceBytes * 1.01)
  return Math.ceil((settings.videoBitrate + (settings.keepAudio ? settings.audioBitrate : 0)) * Math.max(0, durationSec) / 8 * 1.02)
}
export function validateSettings(s: JoinSettings): void {
  if (!Number.isFinite(s.maxHeight) || s.maxHeight < 360 || s.maxHeight > 1080 ||
      !Number.isFinite(s.videoBitrate) || s.videoBitrate < 500_000 || s.videoBitrate > 12_000_000 ||
      ![24, 25, 30, 60].includes(s.fps) || !Number.isFinite(s.audioBitrate) ||
      s.audioBitrate < 64_000 || s.audioBitrate > 256_000 || !['contain', 'cover'].includes(s.fit)) {
    throw new Error('Choose a resolution of 360–1080, video bitrate of 0.5–12 Mbps, 24/25/30/60 fps and audio bitrate of 64–256 kbps.')
  }
}
