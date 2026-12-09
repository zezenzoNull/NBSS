// Run against `npx vite preview --host 127.0.0.1 --port 4173` after building.
// Uses the installed Chrome; no browser downloads or dependencies are added.
import { chromium, expect } from '@playwright/test'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
const origin = process.env.AUDIO_TEST_URL ?? 'http://127.0.0.1:4173', root = resolve(import.meta.dirname, '../../test-fixtures/generated/audio')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }), errors = []
page.on('pageerror', e => errors.push(e.message))
await page.addInitScript(() => { delete window.showSaveFilePicker })
try {
  await page.goto(`${origin}/#/audio/auto`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Let the song breathe again.')
  await page.locator('input[type=file]').setInputFiles(join(root, 'clean.wav'))
  await expect(page.getByRole('heading', { name: 'Listen & compare' })).toBeVisible({ timeout: 60000 })
  await expect(page.getByText('44,100 Hz', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Play comparison' }).click()
  await expect(page.getByRole('button', { name: 'Pause comparison' })).toBeVisible()
  await page.keyboard.press('a'); await expect(page.getByRole('button', { name: 'A · Original' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('b'); await expect(page.getByRole('button', { name: 'B · Restored' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('slider', { name: 'Playback position', exact: true }).fill('3')
  await page.getByLabel('Match loudness', { exact: true }).uncheck(); await page.getByLabel('Match loudness', { exact: true }).check()
  await page.getByLabel('Loop', { exact: true }).check()
  await page.getByRole('button', { name: 'Pause comparison' }).click()
  await page.getByText('Spectrum comparison', { exact: true }).click()
  await expect(page.getByRole('img', { name: /Average spectrum/ })).toBeVisible()
  await page.getByRole('button', { name: 'Gentle', exact: true }).click()
  await expect(page.locator('[data-applied-preset="gentle"]')).toBeVisible({ timeout: 60000 })
  await page.getByText('What was applied / module controls', { exact: true }).click()
  await expect(page.getByLabel('Gentle dynamics control', { exact: true })).not.toBeChecked()
  await page.getByLabel('Trim surrounding silence', { exact: true }).check()
  await expect(page.getByRole('button', { name: 'Cancel restoration' })).toBeHidden({ timeout: 60000 })
  // Let the debounced toggle finish before encoding its result.
  await page.waitForTimeout(1500)
  await page.getByText('What was applied / module controls', { exact: true }).click()
  const exports = []
  for (const format of ['wav', 'mp3', 'flac']) {
    await page.getByLabel('Format', { exact: true }).selectOption(format)
    await page.getByRole('button', { name: /Prepare (export|again)/ }).click()
    const save = page.getByRole('button', { name: /Save file/ })
    await expect(save).toBeVisible({ timeout: 120000 })
    const downloaded = page.waitForEvent('download'); await save.click(); const download = await downloaded, bytes = await readFile(await download.path())
    if (!download.suggestedFilename().endsWith(`.${format}`) || bytes.length < 1000) throw new Error(`Invalid ${format} export`)
    if (format === 'wav' && (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.readUInt32LE(24) !== 44100 || bytes.readUInt16LE(34) !== 24)) throw new Error('WAV export lost native rate/depth')
    console.log(`${format.toUpperCase()} export: ${bytes.length} bytes, ${download.suggestedFilename()}`)
    if (format !== 'wav') exports.push({ name: download.suggestedFilename(), mimeType: format === 'mp3' ? 'audio/mpeg' : 'audio/flac', buffer: bytes })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const overflowing = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  if (overflowing) throw new Error('Mobile page overflows horizontally')
  for (const name of ['A · Original', 'B · Restored']) { const box = await page.getByRole('button', { name }).boundingBox(); if (!box || box.width < 40 || box.height < 40) throw new Error('Small mobile touch target') }
  await mkdir(resolve(import.meta.dirname, 'artifacts'), { recursive: true })
  await page.screenshot({ path: resolve(import.meta.dirname, 'artifacts/mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1000 }); await page.screenshot({ path: resolve(import.meta.dirname, 'artifacts/desktop.png'), fullPage: true })
  for (const output of exports) {
    await page.locator('input[type=file]').setInputFiles(output)
    await expect(page.getByRole('heading', { name: 'Listen & compare' })).toBeVisible({ timeout: 60000 })
    await expect(page.getByText('44,100 Hz', { exact: true })).toBeVisible()
  }
  // A longer real buffer makes the cancellation window independent of laptop speed.
  const short = await readFile(join(root, 'clean.wav')), payload = short.subarray(44), longer = Buffer.alloc(44 + payload.length * 5)
  short.copy(longer, 0, 0, 44); for (let i = 0; i < 5; i++) payload.copy(longer, 44 + i * payload.length)
  longer.writeUInt32LE(longer.length - 8, 4); longer.writeUInt32LE(longer.length - 44, 40)
  await page.locator('input[type=file]').setInputFiles({ name: 'cancel-60s.wav', mimeType: 'audio/wav', buffer: longer })
  await expect(page.locator('[data-applied-preset="balanced"]')).toBeVisible({ timeout: 60000 })
  await page.getByRole('button', { name: 'Strong', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel restoration' }).click({ timeout: 10000 })
  await expect(page.getByText('Processing cancelled.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Apply latest settings' }).click()
  await expect(page.locator('[data-applied-preset="strong"]')).toBeVisible({ timeout: 60000 })
  await page.locator('input[type=file]').setInputFiles(join(root, 'long-10min.wav'))
  await page.getByRole('button', { name: 'Cancel import' }).click({ timeout: 10000 })
  await expect(page.getByText('Processing cancelled.', { exact: false })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(join(root, 'corrupt.wav'))
  await expect(page.getByRole('alert')).toContainText('could not be opened', { timeout: 120000 })
  if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`)
  console.log('Desktop/mobile import, A/B, seek, presets, trim, WAV/MP3/FLAC export + reimport, cancellation/resume and corrupt-file rejection passed.')
} catch (e) { console.error((await page.locator('body').innerText()).slice(-7000)); throw e }
finally { await browser.close() }
