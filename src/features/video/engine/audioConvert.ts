/** Bounded, linear PCM resampler. No DOM or AudioContext dependency.
 * For 5.1 use FL, FR, FC, LFE, SL, SR order, normalized to prevent clipping.
 * Other multichannel layouts fold their extra channels equally into L/R.
 * Linear interpolation is deliberately modest quality; this is not a mastering resampler. */
export function mixStereo(channels: Float32Array[]): [Float32Array, Float32Array] {
  const length = channels[0]?.length ?? 0
  if (channels.length === 1) return [channels[0], channels[0]]
  if (channels.length === 2) return [channels[0], channels[1]]
  const left = new Float32Array(length), right = new Float32Array(length)
  const surround = Math.SQRT1_2
  for (let i = 0; i < length; i++) {
    if (channels.length === 6) {
      const center = channels[2][i] * surround + channels[3][i] * 0.5
      const norm = 1 + surround + 0.5 + surround
      left[i] = (channels[0][i] + center + channels[4][i] * surround) / norm
      right[i] = (channels[1][i] + center + channels[5][i] * surround) / norm
    } else {
      let extra = 0
      for (let c = 2; c < channels.length; c++) extra += channels[c][i] * 0.5
      const norm = 1 + Math.max(0, channels.length - 2) * 0.5
      left[i] = ((channels[0]?.[i] ?? 0) + extra) / norm
      right[i] = ((channels[1]?.[i] ?? 0) + extra) / norm
    }
  }
  return [left, right]
}
/** Output planar stereo, one contiguous buffer suitable for AudioSample f32-planar. */
export function resampleStereo(channels: Float32Array[], inputRate: number, outputRate = 48_000,
  frameCount = Math.round((channels[0]?.length ?? 0) * outputRate / inputRate), sourceOffset = 0): Float32Array<ArrayBuffer> {
  const stereo = mixStereo(channels)
  const result = new Float32Array(frameCount * 2)
  for (let channel = 0; channel < 2; channel++) {
    const source = stereo[channel]
    if (!source.length) continue
    for (let i = 0; i < frameCount; i++) {
      const position = Math.max(0, Math.min(source.length - 1, sourceOffset + i * inputRate / outputRate))
      const a = Math.floor(position), b = Math.min(a + 1, source.length - 1)
      result[channel * frameCount + i] = source[a] + (source[b] - source[a]) * (position - a)
    }
  }
  return result
}
export function silence(frameCount: number): Float32Array<ArrayBuffer> { return new Float32Array(frameCount * 2) }
/** Place decoded chunks on an absolute 48 kHz clip clock. Rounding never accumulates per packet. */
export function audioChunkRange(timestamp: number, duration: number, trimStart: number, totalFrames: number) {
  const start = Math.max(0, Math.min(totalFrames, Math.ceil((timestamp - trimStart) * 48_000 - 1e-6)))
  const end = Math.max(start, Math.min(totalFrames, Math.ceil((timestamp + duration - trimStart) * 48_000 - 1e-6)))
  return { start, end }
}
