import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const fixture = resolve('test-fixtures/generated/audio/studio-noisy.wav')
test.beforeAll(() => {
  const source = resolve('test-fixtures/generated/audio/hissy-old.wav')
  if (!existsSync(source))
    execFileSync(process.execPath, ['scripts/gen-audio-fixtures.mjs'], { stdio: 'inherit' })
  const bytes = readFileSync(source)
  // A known noise-only opening makes noiseprint capture meaningful.
  let seed = 79
  for (let i = 0; i < 22050; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    bytes.writeInt16LE(Math.round((seed / 2147483648) * 300), 44 + i * 2)
  }
  writeFileSync(fixture, bytes)
})
async function choose(page: Page, menu: string, item: string) {
  await page.getByRole('button', { name: menu, exact: true }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}
async function selected(page: Page, start: number, end: number) {
  await page.getByLabel('Selection start', { exact: true }).fill(String(start))
  await page.getByLabel('Selection end', { exact: true }).fill(String(end))
}
async function idle(page: Page) {
  await expect(page.getByRole('dialog', { name: 'Processing…', exact: true })).toHaveCount(0)
}

test('classic editor: cut, undo, normalize, capture noiseprint, reduce noise, reopen and export real WAV', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Exercise the download fallback rather than an OS save dialog in automation.
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })
  )
  await page.goto('/?e2e=1#/audio/studio')
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
  await expect(page.getByTestId('studio-waveform')).toBeVisible()
  await idle(page)
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:12.000')
  // A real pointer selection, followed by exact numeric adjustment.
  const canvas = page.getByTestId('studio-waveform'),
    box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 48 + (box.width - 48) / 6, box.y + 110)
  await page.mouse.down()
  await page.mouse.move(box.x + 48 + (box.width - 48) / 4, box.y + 110, { steps: 10 })
  await page.mouse.up()
  expect(
    Number(await page.getByLabel('Selection end', { exact: true }).inputValue())
  ).toBeGreaterThan(Number(await page.getByLabel('Selection start', { exact: true }).inputValue()))
  await selected(page, 2, 3)
  await page.getByRole('button', { name: 'Cut', exact: true }).click()
  await idle(page)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:11.000')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await idle(page)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:12.000')
  await selected(page, 0, 12)
  await page.getByRole('button', { name: 'Normalize', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Normalize', exact: true })
    .getByRole('button', { name: 'Preview', exact: true })
    .click()
  await idle(page)
  await page
    .getByRole('dialog', { name: 'Normalize', exact: true })
    .getByLabel('Bypass while previewing (A/B)', { exact: true })
    .check()
  await page
    .getByRole('dialog', { name: 'Normalize', exact: true })
    .getByRole('button', { name: 'OK', exact: true })
    .click()
  await idle(page)
  await expect(page.getByRole('dialog', { name: 'Normalize', exact: true })).toHaveCount(0)
  await selected(page, 0.05, 0.45)
  await page.getByRole('button', { name: 'Noise Reduction', exact: true }).click()
  const noise = page.getByRole('dialog', { name: 'Noise Reduction', exact: true })
  await noise.getByRole('button', { name: 'Capture noiseprint', exact: true }).click()
  await idle(page)
  await expect(noise.getByText('1025 power bins captured locally.')).toBeVisible()
  await noise.getByRole('button', { name: 'Cancel', exact: true }).click()
  await selected(page, 0, 12)
  await page.getByRole('button', { name: 'Noise Reduction', exact: true }).click()
  await noise.getByRole('button', { name: 'Preview', exact: true }).click()
  await idle(page)
  await noise.getByRole('button', { name: 'OK', exact: true }).click()
  await idle(page)
  await expect(page.getByRole('button', { name: '2. Noise Reduction', exact: true })).toBeVisible()
  await choose(page, 'View', 'Spectrogram')
  await expect(page.getByTestId('studio-spectrogram')).toBeVisible()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await choose(page, 'File', 'Save')
  await choose(page, 'File', 'Close')
  await page
    .getByRole('button', { name: /studio-noisy.wav/ })
    .first()
    .click()
  await idle(page)
  await expect(page.getByTestId('studio-waveform')).toBeVisible()
  // Return to the waveform layout for the requested desktop screenshot.
  await choose(page, 'View', 'Spectrogram')
  await selected(page, 2, 4.5)
  mkdirSync(resolve('test-fixtures/generated'), { recursive: true })
  await page.screenshot({ path: resolve('test-fixtures/generated/studio.png') })
  await choose(page, 'File', 'Export / Render As…')
  const output = page.getByRole('dialog', { name: 'Render As', exact: true })
  await output.getByRole('button', { name: 'Render', exact: true }).click()
  await expect(output.getByRole('button', { name: 'Save file', exact: true })).toBeEnabled()
  const downloadPromise = page.waitForEvent('download')
  await output.getByRole('button', { name: 'Save file', exact: true }).click()
  const download = await downloadPromise,
    path = testInfo.outputPath('studio-restored.wav')
  await download.saveAs(path)
  expect(await download.failure()).toBeNull()
  const wav = readFileSync(path),
    view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
  let channels = 0,
    rate = 0,
    depth = 0,
    dataOffset = 0,
    dataBytes = 0
  for (let p = 12; p + 8 <= wav.length; ) {
    const id = wav.toString('ascii', p, p + 4),
      size = view.getUint32(p + 4, true)
    if (id === 'fmt ') {
      channels = view.getUint16(p + 10, true)
      rate = view.getUint32(p + 12, true)
      depth = view.getUint16(p + 22, true)
    }
    if (id === 'data') {
      dataOffset = p + 8
      dataBytes = size
      break
    }
    p += 8 + size + (size % 2)
  }
  expect(rate).toBe(44100)
  expect(channels).toBe(1)
  expect(depth).toBe(24)
  expect(dataBytes / (depth / 8) / channels).toBe(12 * 44100)
  let peak = 0
  for (let p = dataOffset; p < dataOffset + dataBytes; p += 3) {
    let v = wav[p] | (wav[p + 1] << 8) | (wav[p + 2] << 16)
    if (v & 0x800000) v -= 0x1000000
    peak = Math.max(peak, Math.abs(v / 8388608))
  }
  expect(peak).toBeGreaterThan(0.1)
  expect(peak).toBeLessThan(0.95)
  expect(errors).toEqual([])
  console.log(
    `STUDIO_WAV ${JSON.stringify({ frames: dataBytes / 3, rate, channels, depth, peak })}`
  )
})

test('narrow layout and transport preserve the editor after cancelling an effect dialog', async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await page.goto('/?e2e=1#/audio/studio')
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
  await expect(page.getByTestId('studio-waveform')).toBeVisible()
  await idle(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await choose(page, 'Effects', 'Pitch › Shift…')
  await page
    .getByRole('dialog', { name: 'Pitch Shift', exact: true })
    .getByRole('button', { name: 'Cancel', exact: true })
    .click()
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:12.000')
  await page.getByRole('button', { name: 'Play All', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeDisabled()
})

test('processing cancellation, clipboard, spectral preview and batch output remain functional', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?e2e=1#/audio/studio')
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
  await expect(page.getByTestId('studio-waveform')).toBeVisible()
  await idle(page)
  await choose(page, 'Tools', 'Vinyl Restoration…')
  const vinyl = page.getByRole('dialog', { name: 'Auto Restore', exact: true })
  await expect(
    vinyl.getByLabel('Vinyl chain (clicks, hiss and mains)', { exact: true })
  ).toBeChecked()
  await vinyl.getByRole('button', { name: 'Cancel', exact: true }).click()
  await selected(page, 1, 2)
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await idle(page)
  await selected(page, 3, 3)
  await page.getByRole('button', { name: 'Paste', exact: true }).click()
  await idle(page)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:13.000')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await idle(page)
  await choose(page, 'View', 'Spectrogram')
  const spec = page.getByTestId('studio-spectrogram'),
    box = (await spec.boundingBox())!
  await page.mouse.move(box.x + 250, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 360, box.y + 80, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Attenuate…', exact: true }).click()
  const attenuate = page.getByRole('dialog', { name: 'Attenuate Spectral Selection', exact: true })
  await attenuate.getByRole('button', { name: 'Preview', exact: true }).click()
  await idle(page)
  await attenuate.getByRole('button', { name: 'OK', exact: true }).click()
  await idle(page)
  // A whole-song WSOLA render is slow enough to cancel while genuinely in flight.
  await selected(page, 0, 12)
  await choose(page, 'Process', 'Time Stretch…')
  await page
    .getByRole('dialog', { name: 'Time Stretch', exact: true })
    .getByRole('button', { name: 'OK', exact: true })
    .click()
  const progress = page.getByRole('dialog', { name: 'Processing…', exact: true })
  await expect(progress).toBeVisible()
  await progress.getByRole('button', { name: 'Cancel', exact: true }).click()
  await idle(page)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:12.000')
  await page
    .getByRole('dialog', { name: 'Time Stretch', exact: true })
    .getByRole('button', { name: 'Cancel', exact: true })
    .click()
  // The worker was terminated on cancel; another edit must reload persisted PCM.
  await page.getByRole('button', { name: 'Normalize', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Normalize', exact: true })
    .getByRole('button', { name: 'OK', exact: true })
    .click()
  await idle(page)
  await choose(page, 'Tools', 'Batch Processing…')
  const batch = page.getByRole('dialog', { name: 'Batch Processing', exact: true })
  await batch.locator('input[type=file]').setInputFiles(fixture)
  const downloaded = page.waitForEvent('download')
  await batch.getByRole('button', { name: 'Start batch', exact: true }).click()
  const download = await downloaded
  await download.saveAs(testInfo.outputPath('batch.wav'))
  expect(await download.failure()).toBeNull()
  await expect(batch.getByText('Saved', { exact: true })).toBeVisible()
  expect(readFileSync(testInfo.outputPath('batch.wav')).length).toBeGreaterThan(100000)
  expect(errors).toEqual([])
})
