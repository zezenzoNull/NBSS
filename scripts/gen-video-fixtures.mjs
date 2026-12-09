import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const directory = fileURLToPath(new URL('../test-fixtures/generated/', import.meta.url))
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg'
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe'
try { execFileSync(ffmpeg, ['-version'], { stdio: 'pipe' }); execFileSync(ffprobe, ['-version'], { stdio: 'pipe' }) }
catch { throw new Error('System ffmpeg and ffprobe are required on PATH (or set FFMPEG_PATH and FFPROBE_PATH). No browser or binary is downloaded.') }
mkdirSync(directory, { recursive: true })
for (const [name, width, height, fps, duration, color, frequency] of [
  ['clip1.mp4', 1280, 720, 30, 4, 'red', 440],
  ['clip2.mp4', 720, 1280, 25, 3, 'green', 880],
  ['clip3.mp4', 640, 480, 24, 3, 'blue', null],
]) {
  const args = ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=${width}x${height}:r=${fps}:d=${duration}`]
  if (frequency) args.push('-f', 'lavfi', '-i', `sine=frequency=${frequency}:sample_rate=44100:duration=${duration}`)
  args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p')
  if (frequency) args.push('-c:a', 'aac', '-b:a', '96k'); else args.push('-an')
  args.push('-t', String(duration), '-movflags', '+faststart', resolve(directory, name))
  execFileSync(ffmpeg, args, { stdio: 'inherit' })
}
writeFileSync(resolve(directory, 'corrupt.mp4'), randomBytes(2048))
console.log(`Created 3 H.264 fixtures and corrupt.mp4 in ${directory}`)
