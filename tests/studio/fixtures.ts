/** Independent float WAV writer: every channel has a distinct integer sine frequency. */
export function channelFixture(count: number, rate = 8000, frames = 4096) {
  const channels = Array.from({ length: count }, (_, c) => Float32Array.from({ length: frames }, (_, i) =>
    0.2 * Math.sin(2 * Math.PI * (220 + 110 * c) * i / rate)))
  const bytes = new Uint8Array(44 + frames * count * 4), view = new DataView(bytes.buffer)
  const text = (off: number, value: string) => [...value].forEach((ch, i) => { bytes[off + i] = ch.charCodeAt(0) })
  text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 3, true); view.setUint16(22, count, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * count * 4, true)
  view.setUint16(32, count * 4, true); view.setUint16(34, 32, true); text(36, 'data'); view.setUint32(40, frames * count * 4, true)
  for (let i = 0; i < frames; i++) for (let c = 0; c < count; c++) view.setFloat32(44 + (i * count + c) * 4, channels[c][i], true)
  return { audio: { sampleRate: rate, channels }, bytes }
}
