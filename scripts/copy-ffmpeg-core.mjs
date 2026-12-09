// Copies the single-threaded ffmpeg.wasm core into public/ so it is self-hosted
// (GitHub Pages cannot rely on third-party CDNs being reachable / CORS-friendly).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm')
const dest = join(root, 'public', 'ffmpeg')
if (!existsSync(src)) {
  console.warn('[copy-ffmpeg-core] @ffmpeg/core not installed; skipping')
  process.exit(0)
}
mkdirSync(dest, { recursive: true })
for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) copyFileSync(join(src, f), join(dest, f))
console.log('[copy-ffmpeg-core] copied core to public/ffmpeg')
