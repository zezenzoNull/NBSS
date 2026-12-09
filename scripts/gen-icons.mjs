// Rasterize our deliberately simple rect-only SVG with 4x supersampling.
// No native image library, browser, or npm dependency is needed.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const source = readFileSync(new URL('../public/logo.svg', import.meta.url), 'utf8')
const shapes = [...source.matchAll(/<rect\s+([^>]+)\/>/g)].map(([, attributes]) => {
  const values = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]+)"/g)].map(([, key, value]) => [key, value]))
  return { x: +values.x, y: +values.y, w: +values.width, h: +values.height, r: +(values.rx ?? 0), color: values.fill.match(/[a-f\d]{2}/gi).map(value => parseInt(value, 16)) }
})

function contains(shape, x, y) {
  if (x < shape.x || y < shape.y || x >= shape.x + shape.w || y >= shape.y + shape.h) return false
  const dx = Math.max(shape.x + shape.r - x, 0, x - (shape.x + shape.w - shape.r))
  const dy = Math.max(shape.y + shape.r - y, 0, y - (shape.y + shape.h - shape.r))
  return dx * dx + dy * dy <= shape.r * shape.r
}
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(name, data) {
  const type = Buffer.from(name)
  const result = Buffer.alloc(data.length + 12)
  result.writeUInt32BE(data.length)
  type.copy(result, 4); data.copy(result, 8)
  result.writeUInt32BE(crc32(Buffer.concat([type, data])), result.length - 4)
  return result
}
function png(size, maskable) {
  const rows = Buffer.alloc(size * (1 + size * 3))
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const total = [0, 0, 0]
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      let px = (x + (sx + 0.5) / 4) * 512 / size
      let py = (y + (sy + 0.5) / 4) * 512 / size
      // Inset artwork to stay within the maskable icon's 80% safe circle.
      if (maskable) { px = (px - 256) / 0.88 + 256; py = (py - 256) / 0.88 + 256 }
      let color = [11, 13, 18]
      for (const shape of shapes) if (contains(shape, px, py)) color = shape.color
      for (let c = 0; c < 3; c++) total[c] += color[c]
    }
    const offset = y * (1 + size * 3) + 1 + x * 3
    for (let c = 0; c < 3; c++) rows[offset + c] = Math.round(total[c] / 16)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
const destination = new URL('../public/icons/', import.meta.url)
mkdirSync(destination, { recursive: true })
for (const [name, size, maskable] of [['icon-192', 192, false], ['icon-512', 512, false], ['maskable-512', 512, true]]) {
  writeFileSync(new URL(`${name}.png`, destination), png(size, maskable))
}
console.log(`Generated icons from logo.svg in ${fileURLToPath(destination)}`)
