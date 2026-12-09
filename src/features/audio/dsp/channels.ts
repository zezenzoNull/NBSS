import type { AudioData } from './types'

export const MAX_CHANNELS = 32
export const PCM_WARNING_BYTES = 1.5 * 1024 ** 3
export const pcmBytes = (frames: number, channels: number) => frames * channels * 4
export function checkChannelCount(count: number, maximum = MAX_CHANNELS) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_CHANNELS)
    throw new Error('Please use audio with 1–32 channels. Files with more than 32 channels cannot be opened.')
  if (count > maximum)
    throw new Error('This recording has more than 2 channels. Please open it in the Advanced Studio to edit all channels.')
}

/** Equal-weight averages, odd numbered channels left and even numbered channels right.
 * A common gain also handles over-full-scale float sources without clipping monitoring. */
export function mixChannels(a: AudioData, count: 1 | 2): AudioData {
  checkChannelCount(a.channels.length)
  const groups = Array.from({ length: count }, (_, side) =>
    a.channels.filter((_, c) => count === 1 || c % 2 === side))
  if (!groups[1]?.length && count === 2) groups[1] = groups[0]
  const channels = groups.map(group => {
    const out = new Float32Array(a.channels[0].length)
    for (let i = 0; i < out.length; i++) {
      let value = 0
      for (const ch of group) value += ch[i] / group.length
      out[i] = value
    }
    return out
  })
  let peak = 1
  for (const ch of channels) for (const value of ch) peak = Math.max(peak, Math.abs(value))
  if (peak > 1) for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] /= peak
  return { sampleRate: a.sampleRate, channels }
}
export function extractChannels(a: AudioData, indices: number[]): AudioData {
  checkChannelCount(indices.length)
  if (new Set(indices).size !== indices.length || indices.some(c => !Number.isInteger(c) || !a.channels[c]))
    throw new Error('Choose valid channels once each.')
  return { sampleRate: a.sampleRate, channels: indices.map(c => a.channels[c].slice()) }
}
export function splitChannels(a: AudioData): AudioData[] {
  return a.channels.map((_, c) => extractChannels(a, [c]))
}
/** File order is channel order; shorter files are padded with true silence. */
export function mergeChannels(files: AudioData[]): AudioData {
  checkChannelCount(files.length)
  if (files.some(a => a.channels.length !== 1 || a.sampleRate !== files[0].sampleRate))
    throw new Error('Choose mono files with the same sample rate to merge as audio channels.')
  const frames = Math.max(...files.map(a => a.channels[0].length))
  return { sampleRate: files[0].sampleRate, channels: files.map(a => {
    const out = new Float32Array(frames); out.set(a.channels[0]); return out
  }) }
}
