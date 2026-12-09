import type { AudioData, ProcessingControl } from './types'
export const sinc = (x: number) => Math.abs(x) < 1e-12 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
/** Blackman-windowed sinc, 64 source taps (expanded when downsampling), 1024 fractional phases. */
export function resample(a: AudioData, sampleRate: number, control?: ProcessingControl): AudioData {
  if (sampleRate === a.sampleRate) return { sampleRate, channels: a.channels.map(c => c.slice()) }
  if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 384000) throw new Error('Unsupported output sample rate.')
  const ratio = sampleRate / a.sampleRate, cutoff = Math.min(1, ratio) * 0.96, radius = Math.ceil(32 / Math.min(1, ratio)), phases = 1024
  const table = Array.from({ length: phases + 1 }, (_, p) => {
    const w = new Float64Array(radius * 2)
    let sum = 0
    for (let j = -radius + 1; j <= radius; j++) { const d = j - p / phases, u = d / radius; const v = Math.abs(u) >= 1 ? 0 : cutoff * sinc(cutoff * d) * (0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u)); w[j + radius - 1] = v; sum += v }
    for (let i = 0; i < w.length; i++) w[i] /= sum
    return w
  })
  return { sampleRate, channels: a.channels.map((x, channel) => {
    const out = new Float32Array(Math.round(x.length * ratio))
    for (let i = 0; i < out.length; i++) {
      if ((i & 16383) === 0) { control?.checkpoint?.(); control?.onProgress?.((channel + i / out.length) / a.channels.length, 'Resampling') }
      const pos = i / ratio, base = Math.floor(pos), phase = Math.round((pos - base) * phases), w = table[phase]
      let v = 0
      for (let j = -radius + 1; j <= radius; j++) v += (x[base + j] ?? 0) * w[j + radius - 1]
      out[i] = v
    }
    return out
  }) }
}
/** Four-phase, 32-tap/phase interpolator. Includes original sample peaks and zero-padded edges. */
const peakPhases = [0.25, 0.5, 0.75].map(frac => {
  const w = new Float64Array(32); let sum = 0
  for (let j = -15; j <= 16; j++) { const d = j - frac; w[j + 15] = sinc(d) * (0.42 + 0.5 * Math.cos(Math.PI * d / 16) + 0.08 * Math.cos(2 * Math.PI * d / 16)); sum += w[j + 15] }
  for (let j = 0; j < 32; j++) w[j] /= sum
  return w
})
export function truePeak(channels: Float32Array[], control?: ProcessingControl): number {
  let peak = 0
  for (const x of channels) for (let i = -1; i < x.length; i++) {
    if ((i & 32767) === 0) control?.checkpoint?.()
    peak = Math.max(peak, Math.abs(x[i] ?? 0))
    // Avoid expensive FIR work on quiet regions; l1 norm of this FIR is < 2.5.
    let near = 0
    for (let j = -15; j <= 16; j++) near = Math.max(near, Math.abs(x[i + j] ?? 0))
    if (near * 2.5 <= peak) continue
    for (const w of peakPhases) { let v = 0; for (let j = -15; j <= 16; j++) v += (x[i + j] ?? 0) * w[j + 15]; peak = Math.max(peak, Math.abs(v)) }
  }
  return peak
}
