import type { AudioData } from '../audio/dsp/types'
import { spectralAttenuate, spectralRepair } from '../audio/dsp/spectralEdit'
import { repairShort } from '../audio/dsp/studioTools'
import { resample } from '../audio/dsp/resample'
import { processEffect } from './effects'
import { audioSlice, type EditOp, type Project, type SourceRef } from './project'

export const sourceKey = (s: SourceRef) => s.opfsPath ?? s.idbKey ?? ''
function splice(
  a: AudioData,
  start: number,
  end: number,
  insert?: AudioData
): AudioData {
  const count = a.channels[0].length - (end - start) + (insert?.channels[0].length ?? 0)
  const result = {
    sampleRate: a.sampleRate,
    channels: a.channels.map((c, ch) => {
      const out = new Float32Array(count)
      out.set(c.subarray(0, start))
      if (insert) out.set(insert.channels[ch] ?? insert.channels[0], start)
      out.set(c.subarray(end), start + (insert?.channels[0].length ?? 0))
      return out
    }),
  }
  return result
}
export function applyOp(
  a: AudioData,
  op: EditOp,
  clips = new Map<string, AudioData>(),
  progress?: (p: number, stage: string) => void
): AudioData {
  const length = a.channels[0].length,
    start = Math.min(length, Math.max(0, Math.round(op.start)))
  const end = 'end' in op ? Math.min(length, Math.max(start, Math.round(op.end))) : start
  if (op.type === 'cut' || op.type === 'delete')
    return splice(a, start, end)
  if (op.type === 'crop') return audioSlice(a, start, end)
  if (op.type === 'insertSilence') {
    if (!Number.isInteger(op.frames) || op.frames < 1 || op.frames > a.sampleRate * 3600)
      throw new Error('Silence duration must be between one sample and one hour.')
    return splice(
      a,
      start,
      start,
      { sampleRate: a.sampleRate, channels: a.channels.map(() => new Float32Array(op.frames)) }
    )
  }
  if (op.type === 'paste') {
    let clip = clips.get(sourceKey(op.clip))
    if (!clip) throw new Error('This project’s pasted audio is missing from local storage.')
    if (clip.sampleRate !== a.sampleRate) clip = resample(clip, a.sampleRate)
    return splice(a, start, end, clip)
  }
  // Length/layout changes are structural. Other operations store their channel mask.
  if (a.channels.length > 2 && op.enabledChannels !== undefined &&
      !['channelOp', 'timeStretch', 'autoTrim'].includes(op.type)) {
    const indices = op.enabledChannels
    if (!indices.length) throw new Error('Enable at least one channel to process.')
    if (new Set(indices).size !== indices.length || indices.some(c => !Number.isInteger(c) || !a.channels[c]))
      throw new Error('The selected channels are unavailable in this recording.')
    if (op.type === 'repair') {
      if (!indices.includes(op.channel)) return a
      return repairShort(a, start, end, op.mode, op.channel)
    }
    const subset = { sampleRate: a.sampleRate, channels: indices.map(c => a.channels[c]) }
    const processed = applyOp(subset, { ...op, enabledChannels: undefined }, clips, progress)
    if (processed.channels[0].length !== length) throw new Error('This process changes length; enable all channels first.')
    return { ...a, channels: a.channels.map((ch, c) => {
      const i = indices.indexOf(c); return i < 0 ? ch : processed.channels[i]
    }) }
  }
  if (op.type === 'repair') return repairShort(a, start, end, op.mode, op.channel)
  // Spectral processing needs real context outside the time rectangle.
  if (op.type === 'spectralAttenuate') return spectralAttenuate(a, op, op.db)
  if (op.type === 'spectralRepair') return spectralRepair(a, op)
  if (start === end) throw new Error('Select a non-empty range to process.')
  const processed = processEffect(audioSlice(a, start, end), op, progress)
  if (processed.channels.length !== a.channels.length) {
    if (start !== 0 || end !== length)
      throw new Error('Channel-count changes require the whole file. Use Select All.')
    return processed
  }
  return splice(a, start, end, processed)
}

/** Immutable PCM snapshots, maximum three and 128 MiB. Prefix signatures invalidate
 * branched history even when the branch has the same number of operations. */
export class RenderCache {
  private snapshots: { signature: string; cursor: number; audio: AudioData; bytes: number }[] = []
  constructor(privateBudget = 128 * 1024 * 1024) {
    this.budget = privateBudget
  }
  private readonly budget: number
  clear() {
    this.snapshots = []
  }
  render(
    source: AudioData,
    project: Project,
    clips = new Map<string, AudioData>(),
    progress?: (p: number, stage: string) => void
  ): AudioData {
    const prefix = (cursor: number) =>
      `${sourceKey(project.source)}:${JSON.stringify(project.ops.slice(0, cursor))}`
    this.snapshots = this.snapshots.filter((s) => s.signature === prefix(s.cursor))
    const nearest = this.snapshots
      .filter((s) => s.cursor <= project.cursor)
      .sort((a, b) => b.cursor - a.cursor)[0]
    let audio = nearest?.audio ?? source
    const from = nearest?.cursor ?? 0
    for (let i = from; i < project.cursor; i++) {
      progress?.(i / Math.max(1, project.cursor), `Rendering edit ${i + 1} of ${project.cursor}`)
      audio = applyOp(audio, project.ops[i], clips, (p, stage) =>
        progress?.((i + p) / project.cursor, stage)
      )
    }
    if (!this.snapshots.some((s) => s.signature === prefix(project.cursor))) {
      const bytes = audio.channels.reduce((n, c) => n + c.byteLength, 0)
      if (bytes <= this.budget)
        this.snapshots.push({
          signature: prefix(project.cursor),
          cursor: project.cursor,
          audio,
          bytes,
        })
    }
    while (
      this.snapshots.length > 3 ||
      this.snapshots.reduce((n, s) => n + s.bytes, 0) > this.budget
    )
      this.snapshots.shift()
    progress?.(1, 'Render complete')
    return audio
  }
}
