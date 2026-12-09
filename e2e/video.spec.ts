import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg', ffprobe = process.env.FFPROBE_PATH || 'ffprobe'
const fixture = (name: string) => resolve('test-fixtures/generated', name)
test.beforeAll(() => {
  if (!existsSync(fixture('clip1.mp4'))) execFileSync(process.execPath, ['scripts/gen-video-fixtures.mjs'], { stdio: 'inherit' })
})
for (const engine of ['webcodecs', 'ffmpeg'] as const) test(`${engine}: joins reordered mixed clips and excludes corrupt video`, async ({ page }, testInfo) => {
  const browserErrors: string[] = []
  page.on('pageerror', e => { browserErrors.push(e.message); console.log(`BROWSER_ERROR ${e.message}`) })
  await page.goto('/?e2e=1#/video')
  await page.waitForLoadState('networkidle')
  await page.locator('input[type=file]').first().setInputFiles(['clip1.mp4', 'clip2.mp4', 'clip3.mp4', 'corrupt.mp4'].map(fixture))
  await expect(page.getByText('4 clips · 3 ready', { exact: false })).toBeVisible()
  await expect(page.getByTestId('selected-engine')).toHaveText('webcodecs')
  await expect(page.getByText('Error · excluded')).toBeVisible()
  await page.getByRole('button', { name: 'Move clip1.mp4 down', exact: true }).click()
  await expect(page.getByTestId('clip-card').first()).toContainText('clip2.mp4')
  await page.getByRole('button', { name: 'Small', exact: true }).click()
  await page.getByText('Advanced · export engine').click()
  await page.getByLabel('Export engine', { exact: true }).selectOption(engine)
  await expect(page.getByTestId('selected-engine')).toHaveText(engine)
  const started = Date.now()
  const downloadPromise = page.waitForEvent('download', { timeout: 160_000 })
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  const download = await downloadPromise
  const path = testInfo.outputPath(`${engine}-joined.mp4`)
  await download.saveAs(path)
  expect(await download.failure()).toBeNull()
  await expect(page.getByText('Your video is ready')).toBeVisible()
  const elapsedSec = (Date.now() - started) / 1000
  const info = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  expect(info.streams.filter((s: { codec_type: string }) => s.codec_type === 'video')).toHaveLength(1)
  expect(info.streams.filter((s: { codec_type: string }) => s.codec_type === 'audio')).toHaveLength(1)
  expect(info.streams.map((s: { codec_name: string }) => s.codec_name).sort()).toEqual(['aac', 'h264'])
  expect(Math.abs(Number(info.format.duration) - 10)).toBeLessThanOrEqual(0.3)
  expect(execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).toBe('')
  // Center pixels prove the actual encoded order: green, red, blue (portrait letterboxed).
  for (const [time, channel] of [[1, 1], [4, 0], [8, 2]]) {
    const rgb = execFileSync(ffmpeg, ['-v', 'error', '-ss', String(time), '-i', path, '-frames:v', '1', '-vf', 'crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'])
    expect(rgb[channel]).toBeGreaterThan(80)
    expect(rgb[channel]).toBeGreaterThan(rgb[(channel + 1) % 3] + 50)
  }
  // Audio positions prove offsets and generated silence instead of audio concatenation drift.
  for (const [time, frequency] of [[0.5, 880], [4, 440], [8, 0]]) {
    const raw = execFileSync(ffmpeg, ['-v', 'error', '-ss', String(time), '-i', path, '-t', '0.5', '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1'])
    const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
    let crossings = 0, energy = 0
    for (let i = 1; i < samples.length; i++) { if (samples[i - 1] <= 0 && samples[i] > 0) crossings++; energy += samples[i] ** 2 }
    if (frequency) expect(Math.abs(crossings / (samples.length / 48000) - frequency)).toBeLessThan(8)
    else expect(Math.sqrt(energy / samples.length)).toBeLessThan(0.001)
  }
  await expect.poll(() => page.getByTestId('result-preview').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1)
  const again = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save again', exact: true }).click()
  const second = await again
  await second.saveAs(testInfo.outputPath('saved-again.mp4'))
  expect(await second.failure()).toBeNull()
  expect(browserErrors).toEqual([])
  await page.screenshot({ path: testInfo.outputPath('video-result.png'), fullPage: true })
  const measurement = { engine, inputDurationSec: 10, elapsedSec, speed: 10 / elapsedSec, bytes: Number(info.format.size), durationSec: Number(info.format.duration) }
  writeFileSync(testInfo.outputPath('measurement.json'), JSON.stringify(measurement, null, 2))
  console.log(`VIDEO_MEASUREMENT ${JSON.stringify(measurement)}`)
  await page.getByRole('button', { name: 'Start new', exact: true }).click()
  await expect.poll(() => page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const names: string[] = []
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) if (name.startsWith('swar-video-')) names.push(name)
    return names.length
  })).toBe(0)
})

async function prepare(page: Page, files: string[], engine: 'webcodecs' | 'ffmpeg' = 'webcodecs', path = '/?e2e=1#/video') {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  await page.locator('input[type=file]').first().setInputFiles(files.map(fixture))
  await expect(page.getByText(`${files.length} clips · ${files.length} ready`, { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Small', exact: true }).click()
  await page.getByText('Advanced · export engine').click()
  await page.getByLabel('Export engine', { exact: true }).selectOption(engine)
  await expect(page.getByTestId('selected-engine')).toHaveText(engine)
}
test('trim, sequential preview, remove audio, and memory fallback', async ({ page }, testInfo) => {
  await page.addInitScript(() => { Object.defineProperty(navigator.storage, 'getDirectory', { value: undefined }) })
  await prepare(page, ['clip1.mp4', 'clip2.mp4', 'clip3.mp4'])
  await page.getByTestId('clip-card').first().getByRole('button', { name: 'Trim', exact: true }).click()
  const first = page.getByTestId('clip-card').first()
  await first.getByLabel('Start (seconds)').fill('0.33')
  await first.getByLabel('End (seconds)').fill('2.12')
  await first.getByRole('button', { name: 'Apply trim', exact: true }).click()
  await expect(first).toContainText('Trim: 0.33–2.12 s')
  await page.getByRole('button', { name: 'Preview order', exact: true }).click()
  await page.getByRole('button', { name: 'Next clip', exact: true }).click()
  await expect(page.getByText('2 / 3 · clip2.mp4', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Previous clip', exact: true }).click()
  await expect(page.getByText('1 / 3 · clip1.mp4', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Remove clip3.mp4', exact: true }).click()
  await page.getByLabel('Keep audio', { exact: true }).uncheck()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  const download = await downloadPromise
  const path = testInfo.outputPath('trimmed-no-audio.mp4')
  await download.saveAs(path)
  const info = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  expect(info.streams).toHaveLength(1)
  expect(info.streams[0].codec_name).toBe('h264')
  expect(Math.abs(Number(info.format.duration) - 4.79)).toBeLessThan(0.08)
  execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { stdio: 'pipe' })
})
for (const engine of ['webcodecs', 'ffmpeg'] as const) test(`${engine}: cancel cleans up and allows another export`, async ({ page }) => {
  await prepare(page, Array.from({ length: 10 }, () => 'clip1.mp4'), engine)
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  // Wait for real encoder output before cancelling; this exercises an active worker, not only setup.
  await expect(page.getByText(/Encoding clip \d+ of 10/)).toBeVisible()
  await page.getByRole('button', { name: 'Cancel export', exact: true }).click()
  await expect(page.getByText('Export cancelled. Your clips are ready to try again.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Merge videos', exact: true })).toBeEnabled()
  await expect.poll(() => page.evaluate(async () => {
    let count = 0
    for await (const name of (await navigator.storage.getDirectory() as unknown as { keys(): AsyncIterable<string> }).keys()) if (name.startsWith('swar-video-')) count++
    return count
  })).toBe(0)
  // Keep the retry quick while proving the terminated FFmpeg worker / WebCodecs export can restart.
  for (let i = 0; i < 9; i++) await page.getByTestId('clip-card').last().getByRole('button', { name: 'Remove clip1.mp4', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  const download = await downloadPromise
  expect(await download.failure()).toBeNull()
  await expect(page.getByText('Your video is ready')).toBeVisible()
})
test('passes a picked file handle to the worker and streams to it', async ({ page }, testInfo) => {
  // The OS picker itself needs a person; a real OPFS handle exercises structured clone and disk writes.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { value: async () =>
      (await navigator.storage.getDirectory()).getFileHandle('picked-output.mp4', { create: true }) })
  })
  await prepare(page, ['clip3.mp4'], 'webcodecs', '/#/video')
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  await expect(page.getByText('Saved to picked-output.mp4')).toBeVisible()
  await expect.poll(() => page.getByTestId('result-preview').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1)
  const bytes = await page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('picked-output.mp4')
    return [...new Uint8Array(await (await handle.getFile()).arrayBuffer())]
  })
  const path = testInfo.outputPath('picked-output.mp4')
  writeFileSync(path, new Uint8Array(bytes))
  const info = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  expect(info.streams.map((s: { codec_name: string }) => s.codec_name).sort()).toEqual(['aac', 'h264'])
  expect(Math.abs(Number(info.format.duration) - 3)).toBeLessThan(0.08)
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('picked-output.mp4') })
})
test('Auto selects FFmpeg when the WebCodecs API is absent', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'VideoEncoder', { value: undefined }) })
  await page.goto('/?e2e=1#/video')
  await page.waitForLoadState('networkidle')
  await page.locator('input[type=file]').first().setInputFiles(fixture('clip3.mp4'))
  await expect(page.getByTestId('selected-engine')).toHaveText('ffmpeg')
  await expect(page.getByText('FFmpeg fallback: slow and memory limited')).toBeVisible()
})
test('WebCodecs joins 20 mixed clips without cumulative frame or audio drift', async ({ page }, testInfo) => {
  const files = Array.from({ length: 20 }, (_, i) => `clip${i % 3 + 1}.mp4`)
  await prepare(page, files)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  const download = await downloadPromise
  const path = testInfo.outputPath('twenty-clips.mp4')
  await download.saveAs(path)
  expect(await download.failure()).toBeNull()
  const info = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  const video = info.streams.find((s: { codec_type: string }) => s.codec_type === 'video')
  const audio = info.streams.find((s: { codec_type: string }) => s.codec_type === 'audio')
  expect(Number(video.nb_frames)).toBe(67 * 30)
  expect(Math.abs(Number(video.duration) - 67)).toBeLessThan(0.04)
  expect(Math.abs(Number(audio.duration) - 67)).toBeLessThan(0.04)
  execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { stdio: 'pipe' })
})
