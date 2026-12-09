import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Run this file only in a Pages project: static server rooted at /NBSS/, or LIVE=1.
// Never silently exercise the Vite development server as production coverage.
const live = process.env.LIVE === '1'
const site = live ? 'https://zezenzonull.github.io/NBSS/' : 'http://127.0.0.1:4173/NBSS/'
const fixture = (name: string) => resolve('test-fixtures/generated', name)
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe'
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg'

test.beforeAll(() => {
  if (!existsSync(fixture('audio/hissy-old.wav'))) execFileSync(process.execPath, ['scripts/gen-audio-fixtures.mjs'], { stdio: 'inherit' })
  if (!existsSync(fixture('clip1.mp4'))) execFileSync(process.execPath, ['scripts/gen-video-fixtures.mjs'], { stdio: 'inherit' })
})
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }) })
})

async function open(page: Page, route = '/') {
  const response = await page.goto(`${site}?e2e=1#${route}`)
  if (response) {
    expect(response.ok()).toBe(true)
    expect(response.headers()['cross-origin-opener-policy']).toBeUndefined()
    expect(response.headers()['cross-origin-embedder-policy']).toBeUndefined()
  }
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(false)
}

test(`${live ? 'LIVE' : 'local'} Pages: home, hash routes, service-worker scope and offline reload`, async ({ page, context }, info) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await open(page)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Old favourites.')
  const routes = [
    ['/audio/auto', /Let the song breathe again/], ['/audio/studio', /Studio/i],
    ['/video', /Video joiner & compressor/], ['/settings', /Settings/], ['/help', /A little help, a better result/], ['/', /Old favourites/],
  ] as const
  for (const [route, heading] of routes) {
    // Follow the actual shell links, then refresh the resulting hash URL.
    await open(page)
    await page.locator(`a[href="#${route}"]`).first().click()
    await page.reload()
    expect(new URL(page.url()).hash).toBe(`#${route}`)
    if (route === '/audio/studio') await expect(page.locator('main')).toContainText(heading)
    else await expect(page.getByRole('heading', { level: 1 })).toContainText(heading)
  }
  const scope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return { scope: new URL(registration.scope).pathname, script: new URL(registration.active!.scriptURL).pathname }
  })
  expect(scope).toEqual({ scope: '/NBSS/', script: '/NBSS/sw.js' })
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Old favourites.')
    await page.locator('a[href="#/audio/auto"]').first().click()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Let the song breathe again')
    // Also prove that the precached DSP worker can restore and export WAV offline.
    await page.locator('input[type=file]').first().setInputFiles(fixture('audio/hissy-old.wav'))
    await expect(page.locator('[data-applied-preset="balanced"]')).toBeVisible({ timeout: 120_000 })
    await page.getByRole('button', { name: 'Prepare export', exact: true }).click()
    const save = page.getByRole('button', { name: /^Save file/ })
    await expect(save).toBeVisible()
    const pending = page.waitForEvent('download'); await save.click()
    const download = await pending
    await download.saveAs(info.outputPath('offline-restored.wav'))
    expect(await download.failure()).toBeNull()
  } finally { await context.setOffline(false) }
  expect(errors).toEqual([])
})

test(`${live ? 'LIVE' : 'local'} Pages: MP3 export loads self-hosted core under /NBSS/ffmpeg/`, async ({ page }, info) => {
  const coreResponses: { path: string; status: number }[] = []
  page.on('response', response => {
    const url = new URL(response.url())
    if (/ffmpeg-core\.(js|wasm)$/.test(url.pathname)) {
      expect(url.origin).toBe(new URL(site).origin)
      coreResponses.push({ path: url.pathname, status: response.status() })
    }
  })
  await open(page, '/audio/auto')
  await page.locator('input[type=file]').first().setInputFiles(fixture('audio/hissy-old.wav'))
  await expect(page.locator('[data-applied-preset="balanced"]')).toBeVisible({ timeout: 120_000 })
  await page.getByLabel('Format', { exact: true }).selectOption('mp3')
  await page.getByRole('button', { name: 'Prepare export', exact: true }).click()
  const save = page.getByRole('button', { name: /^Save file/ })
  await expect(save).toBeVisible({ timeout: 120_000 })
  const pending = page.waitForEvent('download'); await save.click()
  const download = await pending, path = info.outputPath('pages-restored.mp3')
  await download.saveAs(path); expect(await download.failure()).toBeNull()
  expect(coreResponses).toEqual(expect.arrayContaining([
    { path: '/NBSS/ffmpeg/ffmpeg-core.js', status: 200 }, { path: '/NBSS/ffmpeg/ffmpeg-core.wasm', status: 200 },
  ]))
  const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  expect(probe.streams[0].codec_name).toBe('mp3')
  expect(Number(probe.streams[0].sample_rate)).toBe(44100)
  expect(Math.abs(Number(probe.format.duration) - 12)).toBeLessThan(0.15)
  execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { stdio: 'pipe' })
  writeFileSync(info.outputPath('core-responses.json'), JSON.stringify(coreResponses, null, 2))
})

test(`${live ? 'LIVE' : 'local'} Pages: three mixed clips merge to a decodable ten-second MP4`, async ({ page }, info) => {
  await open(page, '/video')
  await page.locator('input[type=file]').first().setInputFiles(['clip1.mp4', 'clip2.mp4', 'clip3.mp4'].map(fixture))
  await expect(page.getByText(/3 clips.*3 ready/)).toBeVisible()
  await page.getByRole('button', { name: 'Small', exact: true }).click()
  const pending = page.waitForEvent('download', { timeout: 160_000 })
  await page.getByRole('button', { name: 'Merge videos', exact: true }).click()
  const download = await pending, path = info.outputPath('pages-three-clips.mp4')
  await download.saveAs(path); expect(await download.failure()).toBeNull()
  await expect(page.getByText('Your video is ready', { exact: true })).toBeVisible()
  const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  expect(probe.streams.map((stream: { codec_name: string }) => stream.codec_name).sort()).toEqual(['aac', 'h264'])
  expect(Math.abs(Number(probe.format.duration) - 10)).toBeLessThanOrEqual(0.3)
  execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { stdio: 'pipe' })
  writeFileSync(info.outputPath('video-probe.json'), JSON.stringify(probe, null, 2))
})
