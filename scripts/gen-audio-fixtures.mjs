// Deterministic, streamed PCM16 fixtures. Generated output is gitignored.
import { mkdir, open, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
const root = resolve(import.meta.dirname, '../test-fixtures/generated/audio'), rate = 44100
await mkdir(root, { recursive: true })
function random(seed) { return () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296 * 2 - 1 } }
function clean(i) {
  const t = i / rate, phrase = 0.65 + 0.35 * Math.sin(Math.PI * t / 4) ** 2
  let voice = 0
  for (let h = 1; h <= 16; h++) voice += 0.18 / h * Math.sin(2 * Math.PI * (220 * h * t + 0.0007 * h * Math.sin(2 * Math.PI * 4.7 * t)))
  return phrase * voice + 0.06 * Math.sin(2 * Math.PI * 330 * t) * Math.exp(-(t % 0.25) / 0.04)
}
function lowpass(hz) {
  const w = 2 * Math.PI * hz / rate, c = Math.cos(w), a = Math.sin(w) / Math.SQRT2, a0 = 1 + a, b0 = (1 - c) / (2 * a0), b1 = (1 - c) / a0, a1 = -2 * c / a0, a2 = (1 - a) / a0
  let z1 = 0, z2 = 0
  return x => { const y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b0 * x - a2 * y; return y }
}
async function wav(name, seconds, sample) {
  const frames = Math.round(seconds * rate), bytes = frames * 2, header = Buffer.alloc(44), handle = await open(join(root, `${name}.wav`), 'w')
  header.write('RIFF'); header.writeUInt32LE(36 + bytes, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(bytes, 40)
  try { await handle.write(header); for (let start = 0; start < frames; start += 65536) { const n = Math.min(65536, frames - start), buffer = Buffer.allocUnsafe(n * 2); for (let j = 0; j < n; j++) buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(sample(start + j) * 32768))), j * 2); await handle.write(buffer) } }
  finally { await handle.close() }
  console.log(`${name}.wav: ${seconds}s, ${rate} Hz mono`)
}
await wav('clean', 12, clean)
const noise = random(79), crackle = random(43), lp1 = lowpass(5000), lp2 = lowpass(5000)
await wav('hissy-old', 12, i => lp2(lp1(clean(i))) + 0.025 * noise() + 0.025 * Math.sin(2 * Math.PI * 50 * i / rate) + 0.012 * Math.sin(2 * Math.PI * 100 * i / rate) + (crackle() > 0.9995 ? 0.4 * crackle() : 0))
await wav('clipped', 8, i => Math.max(-0.7, Math.min(0.7, 0.95 * Math.sin(2 * Math.PI * 997 * i / rate))))
await wav('clicks-pops', 8, i => clean(i) + (i > 1000 && i % 13231 === 0 ? 0.7 : 0))
await wav('long-10min', 600, clean)
await writeFile(join(root, 'corrupt.wav'), Buffer.from('This is deliberately not an audio file.'))
console.log(`Fixtures written to ${root}`)
