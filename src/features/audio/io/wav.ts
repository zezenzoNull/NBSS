import { clamp, validateAudio } from '../dsp/types'
import type { AudioData, ProcessingControl } from '../dsp/types'
export type WavDepth = 16 | 24 | 32
/** Read only RIFF chunk headers, even when a large BWF/JUNK chunk precedes PCM. */
export async function wavMetadata(file: Blob): Promise<{ channels: number; sampleRate: number; frames: number; format?: { bitDepth: number; float: boolean } } | undefined> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const tag = (b: Uint8Array, off = 0) => String.fromCharCode(...b.subarray(off, off + 4))
  if (tag(header) !== 'RIFF' || tag(header, 8) !== 'WAVE') return
  let channels = 0, sampleRate = 0, align = 0, format: { bitDepth: number; float: boolean } | undefined
  for (let off = 12; off + 8 <= file.size;) {
    const chunk = new Uint8Array(await file.slice(off, off + 8).arrayBuffer()), size = new DataView(chunk.buffer).getUint32(4, true)
    if (tag(chunk) === 'fmt ' && size >= 16) {
      const fmt = new DataView(await file.slice(off + 8, off + 8 + Math.min(40, size)).arrayBuffer())
      if (fmt.byteLength < 16) return
      channels = fmt.getUint16(2, true); sampleRate = fmt.getUint32(4, true); align = fmt.getUint16(12, true)
      let encoding = fmt.getUint16(0, true)
      if (encoding === 0xfffe && fmt.byteLength >= 40) encoding = fmt.getUint16(24, true)
      if (encoding === 1 || encoding === 3) format = { bitDepth: fmt.getUint16(14, true), float: encoding === 3 }
    }
    if (tag(chunk) === 'data' && channels && align) return { channels, sampleRate, frames: size / align, format }
    off += 8 + size + (size & 1)
  }
}
/** PCM 16/24 or IEEE f32. TPDF dither is applied only to 16-bit quantisation. */
export function encodeWav(a: AudioData, depth: WavDepth = 24, random = Math.random, control?: ProcessingControl): Uint8Array<ArrayBuffer> {
  validateAudio(a)
  const channels = a.channels.length, bytes = depth / 8, size = a.channels[0].length * channels * bytes
  if (size > 0xffffffff - 36) throw new Error('This WAV exceeds the RIFF 4 GB limit. Choose FLAC or a shorter selection.')
  const out = new Uint8Array(44 + size), v = new DataView(out.buffer), str = (off: number, s: string) => { for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i) }
  str(0, 'RIFF'); v.setUint32(4, 36 + size, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, depth === 32 ? 3 : 1, true); v.setUint16(22, channels, true)
  v.setUint32(24, a.sampleRate, true); v.setUint32(28, a.sampleRate * channels * bytes, true); v.setUint16(32, channels * bytes, true); v.setUint16(34, depth, true); str(36, 'data'); v.setUint32(40, size, true)
  let off = 44
  for (let i = 0; i < a.channels[0].length; i++) {
    if ((i & 32767) === 0) { control?.checkpoint?.(); control?.onProgress?.(i / a.channels[0].length, 'Encoding PCM') }
    for (const x of a.channels) {
      if (depth === 32) v.setFloat32(off, x[i], true)
      else { const scale = depth === 16 ? 32768 : 8388608, dither = depth === 16 ? random() - random() : 0, sample = clamp(Math.round(clamp(x[i], -1, 1) * scale + dither), -scale, scale - 1); if (depth === 16) v.setInt16(off, sample, true); else { out[off] = sample & 255; out[off + 1] = (sample >> 8) & 255; out[off + 2] = (sample >> 16) & 255 } }
      off += bytes
    }
  }
  return out
}
export function parseWav(bytes: ArrayBuffer | Uint8Array): AudioData {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), v = new DataView(b.buffer, b.byteOffset, b.byteLength), text = (off: number, n: number) => String.fromCharCode(...b.subarray(off, off + n))
  if (b.length < 44 || text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE') throw new Error('This file is not a valid WAV recording.')
  if (v.getUint32(4, true) + 8 > b.length) throw new Error('The WAV file is truncated.')
  let format = 0, channels = 0, sampleRate = 0, depth = 0, align = 0, data = -1, size = 0
  for (let off = 12; off + 8 <= b.length;) {
    const id = text(off, 4), length = v.getUint32(off + 4, true), start = off + 8
    if (start + length > b.length) throw new Error('The WAV file contains a damaged chunk.')
    if (id === 'fmt ' && length >= 16) { format = v.getUint16(start, true); channels = v.getUint16(start + 2, true); sampleRate = v.getUint32(start + 4, true); align = v.getUint16(start + 12, true); depth = v.getUint16(start + 14, true); if (format === 0xfffe && length >= 40) format = v.getUint16(start + 24, true) }
    if (id === 'data') { data = start; size = length }
    off = start + length + (length & 1)
  }
  if (channels > 32) throw new Error('Files with more than 32 channels cannot be opened.')
  if (data < 0 || ![1, 3].includes(format) || ![8, 16, 24, 32].includes(depth) || (format === 3 && depth !== 32) || channels < 1 || channels > 32 || align !== channels * depth / 8 || size % align !== 0) throw new Error('This WAV encoding is not supported. Please use 1–32 channel PCM or 32-bit float WAV.')
  const frames = size / align, output = Array.from({ length: channels }, () => new Float32Array(frames)), step = depth / 8
  for (let i = 0, off = data; i < frames; i++) for (let c = 0; c < channels; c++, off += step) {
    let value: number
    if (format === 3) value = v.getFloat32(off, true)
    else if (depth === 8) value = (b[off] - 128) / 128
    else if (depth === 16) value = v.getInt16(off, true) / 32768
    else if (depth === 24) value = ((b[off] | b[off + 1] << 8 | b[off + 2] << 16) << 8 >> 8) / 8388608
    else value = v.getInt32(off, true) / 2147483648
    if (!Number.isFinite(value)) throw new Error('The WAV contains invalid samples.')
    output[c][i] = value
  }
  const a = { sampleRate, channels: output }; validateAudio(a); return a
}

/** Read the actual RIFF fmt chunk, including padded/extended headers. */
export function wavFormat(bytes: ArrayBuffer | Uint8Array): { bitDepth: number; float: boolean } | undefined {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const text = (i: number) => String.fromCharCode(...b.subarray(i, i + 4))
  if (b.length < 12 || text(0) !== 'RIFF' || text(8) !== 'WAVE') return
  for (let off = 12; off + 8 <= b.length;) {
    const size = v.getUint32(off + 4, true), start = off + 8
    if (start + size > b.length) return
    if (text(off) === 'fmt ' && size >= 16) {
      let tag = v.getUint16(start, true)
      if (tag === 0xfffe && size >= 40) tag = v.getUint16(start + 24, true)
      if (tag === 1 || tag === 3) return { bitDepth: v.getUint16(start + 14, true), float: tag === 3 }
      return
    }
    off = start + size + (size & 1)
  }
}
