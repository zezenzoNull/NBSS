import { mixChannels, mergeChannels } from '../audio/dsp/channels'
import { audibleRange, statistics, loudnessTrace, nextProblem } from '../audio/dsp/studioTools'
import type { AudioData } from '../audio/dsp/types'
import { createProject, audioSlice, type EffectOp } from './project'
import { loadAudio, storeAudio } from './storage'
import { RenderCache, applyOp, sourceKey } from './render'
import { buildPeaks, peakRange, visiblePeaks, type PeakPyramid } from './peaks'
import { averageSpectrum, captureProfile, spectrogramTile, type SpectrogramTile } from './visuals'
import type { Request, Response, Results, RenderResult } from './protocol'

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<Request>) => void
  postMessage: (message: Response) => void
}
let source: AudioData | undefined,
  sourceId = '',
  current: AudioData | undefined
let pyramids: PeakPyramid[] = []
const cache = new RenderCache(),
  clips = new Map<string, AudioData>(),
  tiles = new Map<string, SpectrogramTile>()
function rendered(audio: AudioData): RenderResult {
  current = audio
  pyramids = audio.channels.map(buildPeaks)
  tiles.clear()
  return {
    audio,
    monitor: audio.channels.length > 2 ? mixChannels(audio, 2) : undefined,
    peak: Math.max(...pyramids.flatMap((p) => peakRange(p, 0, audio.channels[0].length).map(Math.abs))),
    overview: pyramids.map((p) => visiblePeaks(p, 0, audio.channels[0].length, 800)),
    spectrum: averageSpectrum(audio),
  }
}
scope.onmessage = async ({ data: m }) => {
  const progress = (fraction: number, stage: string) =>
    scope.postMessage({ id: m.id, type: 'progress', fraction, stage })
  try {
    let result: unknown
    if (m.type === 'retainClip') {
      result = await storeAudio(await loadAudio(m.data.clip), 'Pasted audio')
    } else if (m.type === 'chain') {
      let a = m.data.audio
      for (let i = 0; i < m.data.ops.length; i++) {
        const op = m.data.ops[i]
        if (['cut', 'paste', 'delete', 'crop', 'insertSilence', 'repair'].includes(op.type) || (m.data.audio.channels.length > 2 && op.type === 'channelOp')) continue
        a = applyOp(
          a,
          { ...op, enabledChannels: undefined, start: 0, end: a.channels[0].length } as EffectOp,
          clips,
          (p, stage) => progress((i + p) / m.data.ops.length, stage)
        )
        progress((i + 1) / m.data.ops.length, `Effect ${i + 1} of ${m.data.ops.length}`)
      }
      result = a
    } else if (m.type === 'init' || m.type === 'merge') {
      const data = m.type === 'merge' ? { audio: mergeChannels(m.data.files), name: m.data.name, format: undefined } : m.data
      progress(0, 'Storing original recording locally')
      const ref = { ...await storeAudio(data.audio, data.name), ...data.format }
      source = data.audio
      sourceId = sourceKey(ref)
      cache.clear()
      clips.clear()
      result = { project: createProject(ref), result: rendered(source) }
    } else if (m.type === 'render') {
      const project = m.data.project
      if (sourceId !== sourceKey(project.source) || !source) {
        progress(0, 'Reading original recording')
        source = await loadAudio(project.source)
        sourceId = sourceKey(project.source)
        cache.clear()
        clips.clear()
      }
      for (const op of project.ops.slice(0, project.cursor))
        if (op.type === 'paste' && !clips.has(sourceKey(op.clip)))
          clips.set(sourceKey(op.clip), await loadAudio(op.clip))
      result = rendered(cache.render(source, project, clips, progress))
    } else {
      if (!current) throw new Error('Open a recording first.')
      if (m.type === 'trimBounds') result = audibleRange(current, m.data.threshold, m.data.keepMs)
      else if (m.type === 'statistics') result = statistics(audioSlice(current, m.data.start, m.data.end))
      else if (m.type === 'loudness') result = loudnessTrace(current)
      else if (m.type === 'find') result = nextProblem(current, m.data.from, m.data.kind)
      else if (m.type === 'copy')
        result = await storeAudio(audioSlice(current, m.data.start, m.data.end), 'Clipboard', true)
      else if (m.type === 'preview') {
        const op = m.data.op
        const processed = applyOp(current, op, clips, progress)
        const end = 'end' in op ? op.end : op.start
        const delta = processed.channels[0].length - current.channels[0].length
        const wet = audioSlice(processed, op.start, end + delta), dry = audioSlice(current, op.start, end)
        result = { wet, dry, wetMonitor: wet.channels.length > 2 ? mixChannels(wet, 2) : undefined, dryMonitor: dry.channels.length > 2 ? mixChannels(dry, 2) : undefined }
      } else if (m.type === 'profile')
        result = captureProfile(audioSlice(current, m.data.start, m.data.end))
      else if (m.type === 'peaks')
        result = pyramids.map((p) => visiblePeaks(p, m.data.start, m.data.end, m.data.width))
      else if (m.type === 'spectrum')
        result = averageSpectrum(audioSlice(current, m.data.start, m.data.end))
      else {
        const key = JSON.stringify(m.data)
        result = tiles.get(key) ?? spectrogramTile(current, m.data)
        tiles.set(key, result as SpectrogramTile)
        while (tiles.size > 6) tiles.delete(tiles.keys().next().value!)
      }
    }
    scope.postMessage({ id: m.id, type: 'result', data: result as Results[keyof Results] })
  } catch (error) {
    scope.postMessage({
      id: m.id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
