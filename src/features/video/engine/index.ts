import { supportsWebCodecs } from '../../../lib/platform'
import { PRESETS } from '../presets'
import type { ClipInfo, EngineId, JoinSettings, VideoEngine } from '../types'
import { outputDimensions } from './dimensions'
import { ffmpegEngine } from './ffmpeg'
import { probeVideo, supportsAvc, webcodecsEngine } from './webcodecs'

export const nativeEngine: VideoEngine = {
  id: 'native', isSupported: async () => false, probe: probeVideo,
  join: async () => { throw new Error('Native Android video export is not installed. Use WebCodecs or FFmpeg.') },
}
export const engines: Record<EngineId, VideoEngine> = { native: nativeEngine, webcodecs: webcodecsEngine, ffmpeg: ffmpegEngine }
export async function selectEngine(settings: JoinSettings = PRESETS.balanced, clips: ClipInfo[] = [], forced: EngineId | 'auto' = 'auto'): Promise<VideoEngine> {
  if (forced !== 'auto') {
    const engine = engines[forced]
    if (!(await engine.isSupported())) throw new Error(`${forced} is unavailable on this device. Choose Auto or FFmpeg.`)
    return engine
  }
  if (await nativeEngine.isSupported()) return nativeEngine
  const { width, height } = clips.length ? outputDimensions(clips, settings.maxHeight) : { width: 1280, height: 720 }
  if (supportsWebCodecs() && await webcodecsEngine.isSupported() && await supportsAvc(settings, width, height)) return webcodecsEngine
  return ffmpegEngine
}
