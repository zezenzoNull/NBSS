import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

// "Original · fastest": clips from one camera are joined without re-compressing the video.
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg', ffprobe = process.env.FFPROBE_PATH || 'ffprobe'
const fixture = (name: string) => resolve('test-fixtures/generated', name)
const same = ['same1.mp4', 'same2.mp4', 'same3.mp4']
test.beforeAll(() => {
  if (!existsSync(fixture('clip1.mp4'))) execFileSync(process.execPath, ['scripts/gen-video-fixtures.mjs'], { stdio: 'inherit' })
  same.forEach((name, i) => {
    if (existsSync(fixture(name))) return
    // Identical encoder settings, like one phone camera: 1080p30 H.264 + AAC, 5 s each, distinct hue and tone.
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=30,hue=h=${i * 120}`,
      '-f', 'lavfi', '-i', `sine=frequency=${440 * (i + 1)}:sample_rate=48000`, '-t', '5', '-c:v', 'libx264', '-preset', 'ultrafast',
      '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', fixture(name)])
  })
})
async function setup(page: Page, files: string[], engine: 'webcodecs' | 'ffmpeg') {
  const notices: string[] = []
  page.on('pageerror', e => notices.push(`ERROR ${e.message}`))
  await page.goto('/?e2e=1#/video'); await page.waitForLoadState('networkidle')
  await page.locator('input[type=file]').first().setInputFiles(files.map(fixture))
  await expect(page.getByText(`${files.length} clips · ${files.length} ready`, { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Original · fastest', exact: true }).click()
  await expect(page.getByTestId('video-preset-help')).toContainText('without re-compressing')
  await page.getByText('Advanced · export engine').click()
  await page.getByLabel('Export engine', { exact: true }).selectOption(engine)
  await expect(page.getByTestId('selected-engine')).toHaveText(engine)
  return notices
}
async function merge(page: Page, path: string) {
  const started = Date.now()
  const pending = page.waitForEvent('download', { timeout: 160_000 })
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  const download = await pending; await download.saveAs(path)
  expect(await download.failure()).toBeNull()
  return (Date.now() - started) / 1000
}
const probe = (path: string) => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))

for (const engine of ['webcodecs', 'ffmpeg'] as const) test(`${engine}: Original copies matching clips without re-encoding`, async ({ page }, info) => {
  const errors = await setup(page, same, engine)
  const path = info.outputPath(`${engine}-original.mp4`)
  const elapsed = await merge(page, path)
  const out = probe(path), video = out.streams.find((s: { codec_type: string }) => s.codec_type === 'video')
  // Untouched 1080p stream: a re-encode would be capped to the 720p Balanced fallback.
  expect([video.codec_name, video.width, video.height]).toEqual(['h264', 1920, 1080])
  expect(out.streams.some((s: { codec_type: string }) => s.codec_type === 'audio')).toBe(true)
  expect(Math.abs(Number(out.format.duration) - 15)).toBeLessThanOrEqual(0.3)
  expect(execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).toBe('')
  // Compressed frames are bit-identical to the source: compare the first clip's video packets.
  const md5 = (file: string, frames: number) => execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-map', '0:v:0', '-c', 'copy', '-frames:v', String(frames), '-bsf:v', 'h264_mp4toannexb', '-f', 'md5', '-'], { encoding: 'utf8' }).trim()
  expect(md5(path, 60)).toBe(md5(fixture('same1.mp4'), 60))
  // The tone changes on clip boundaries (440 → 880 → 1320 Hz), proving audio stays aligned.
  for (const [time, frequency] of [[2, 440], [7, 880], [12, 1320]]) {
    const raw = execFileSync(ffmpeg, ['-v', 'error', '-ss', String(time), '-i', path, '-t', '0.5', '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1'])
    const s = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
    let crossings = 0; for (let i = 1; i < s.length; i++) if (s[i - 1] <= 0 && s[i] > 0) crossings++
    expect(Math.abs(crossings / (s.length / 48000) - frequency)).toBeLessThan(10)
  }
  console.log(`VIDEO_FAST ${JSON.stringify({ engine, elapsedSec: elapsed, bytes: Number(out.format.size) })}`)
  expect(errors).toEqual([])
})

test('Original falls back to Balanced with a notice when clips differ', async ({ page }, info) => {
  await setup(page, ['clip1.mp4', 'clip2.mp4', 'clip3.mp4'], 'webcodecs')
  const path = info.outputPath('mixed-original.mp4')
  await merge(page, path)
  await expect(page.getByText(/re-compressed at Balanced quality/)).toBeVisible()
  const video = probe(path).streams.find((s: { codec_type: string }) => s.codec_type === 'video')
  expect(Math.min(video.width, video.height)).toBeLessThanOrEqual(720)
})

test('suggests Original when every clip comes from one camera, not otherwise', async ({ page }) => {
  await page.goto('/?e2e=1#/video'); await page.waitForLoadState('networkidle')
  await page.locator('input[type=file]').first().setInputFiles(same.map(fixture))
  await expect(page.getByText('These clips can be joined almost instantly')).toBeVisible()
  await page.getByRole('button', { name: 'Use Original · fastest', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Original · fastest', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('These clips can be joined almost instantly')).toHaveCount(0)
  await page.goto('/?e2e=1#/video'); await page.reload(); await page.waitForLoadState('networkidle')
  await page.locator('input[type=file]').first().setInputFiles(['clip1.mp4', 'clip2.mp4'].map(fixture))
  await expect(page.getByText(/2 clips · 2 ready/)).toBeVisible()
  await expect(page.getByText('These clips can be joined almost instantly')).toHaveCount(0)
})
