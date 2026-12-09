import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseTime } from '../src/features/studio/TimeField'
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
  await page.getByLabel('Selection start', { exact: true }).press('Enter')
  await page.getByLabel('Selection end', { exact: true }).fill(String(end))
  await page.getByLabel('Selection end', { exact: true }).press('Enter')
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
    parseTime(await page.getByLabel('Selection end', { exact: true }).inputValue())
  ).toBeGreaterThan(parseTime(await page.getByLabel('Selection start', { exact: true }).inputValue())!)
  await selected(page, 2, 3)
  await page.keyboard.down('Shift')
  await page.mouse.click(box.x + 48 + (box.width - 48) * 0.5 / 12, box.y + 110)
  await page.keyboard.up('Shift')
  await expect(page.getByLabel('Selection end', { exact: true })).toHaveValue('00:00:03.000')
  expect(parseTime(await page.getByLabel('Selection start', { exact: true }).inputValue())).toBeCloseTo(0.5, 1)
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
  // The same modeless window stays open while selecting the whole recording.
  await page.keyboard.press('Control+a')
  await expect(page.getByLabel('Selection end', { exact: true })).toHaveValue('00:00:12.000')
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
  await expect(output.getByLabel('Bit depth', { exact: true })).toHaveValue('16')
  await output.getByLabel('Bit depth', { exact: true }).selectOption('24')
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
  await choose(page, 'Effects', 'Pitch')
  await page.getByRole('menuitem', { name: 'Shift…', exact: true }).click()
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


test('Restoration Pro, typed selection end, paused transport and classic screenshots', async ({ page }) => {
  await page.goto('/?e2e=1#/audio/studio')
  await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
  await expect(page.getByTestId('studio-waveform')).toBeVisible(); await idle(page)
  await selected(page, 0.5, 0.6)
  const end = page.getByLabel('Selection end', { exact: true })
  await end.focus(); await end.press('Control+a'); await end.pressSequentially('0.8')
  await expect(end).toHaveValue('0.8')
  await end.press('Enter'); await end.blur()
  await expect(end).toHaveValue('00:00:00.800')
  await page.getByRole('button', { name: 'Stop', exact: true }).focus()
  await page.keyboard.press('Shift+Home')
  await expect(page.getByLabel('Selection start', { exact: true })).toHaveValue('00:00:00.000')
  await expect(end).toHaveValue('00:00:00.800')
  await page.keyboard.press('Shift+End')
  await expect(end).toHaveValue('00:00:12.000')
  await selected(page, 2, 4.5)
  await page.getByRole('button', { name: 'Play Selection', exact: true }).click()
  await expect.poll(async () => parseTime(await page.locator('.scope-dock .lcd').innerText())).toBeGreaterThan(2.1)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.locator('.transport-hint')).toContainText('Paused')
  await expect(page.locator('.playhead')).toBeVisible()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.locator('.transport-hint')).toContainText('Playing')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.locator('.scope-dock .lcd')).toHaveText('00:00:02.000')
  const toolbar = page.getByRole('toolbar', { name: 'Restoration Pro', exact: true })
  await expect(toolbar).toBeVisible()
  await toolbar.getByRole('button', { name: 'DeHiss', exact: true }).click()
  const hiss = page.getByRole('dialog', { name: 'DeHiss', exact: true })
  await hiss.getByRole('button', { name: 'Preview', exact: true }).click(); await idle(page)
  await hiss.getByLabel('Bypass while previewing (A/B)', { exact: true }).check()
  await hiss.getByRole('button', { name: 'Cancel', exact: true }).click()
  await toolbar.getByRole('button', { name: 'Loudness Meters', exact: true }).click()
  const loudness = page.getByRole('dialog', { name: 'Loudness Meters', exact: true })
  await expect(loudness.getByText('Measuring audio…')).toHaveCount(0)
  await page.screenshot({ path: resolve('test-fixtures/generated/studio-protools.png') })
  await loudness.getByRole('button', { name: 'Close', exact: true }).click()
  await choose(page, 'Process', 'EQ')
  await page.getByRole('menuitem', { name: 'Parametric…', exact: true }).click()
  const eq = page.getByRole('dialog', { name: 'Parametric EQ', exact: true })
  await eq.locator('svg').scrollIntoViewIfNeeded()
  const handle = (await eq.locator('circle').nth(2).boundingBox())!
  const target = await eq.locator('svg').evaluate((svg) => {
    const p = new DOMPoint(220, 70).matrixTransform((svg as SVGSVGElement).getScreenCTM()!)
    return { x: p.x, y: p.y }
  })
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down(); await page.mouse.move(target.x, target.y, { steps: 5 }); await page.mouse.up()
  await expect(eq.getByLabel('Band 3 gain (dB)', { exact: true })).toHaveValue('-7.5')
  await eq.getByRole('button', { name: 'Cancel', exact: true }).click()
  await choose(page, 'Process', 'Fade')
  await expect(page.getByRole('menuitem', { name: 'In', exact: true })).toBeVisible()
  await page.screenshot({ path: resolve('test-fixtures/generated/studio-menu.png') })
  await page.keyboard.press('Escape')
  await choose(page, 'Help', 'About NeeruAI…')
  await expect(page.getByRole('dialog', { name: 'About NeeruAI…', exact: true })).toContainText('by Ujjwal')
  await page.screenshot({ path: resolve('test-fixtures/generated/studio-about.png') })
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await choose(page, 'View', 'Toolbars')
  await page.getByRole('menuitem', { name: 'Restoration Pro', exact: true }).click()
  await expect(toolbar).toHaveCount(0)
})

test('exact editing recovers an empty file, restores selection on Undo, and extracts a region', async ({ page }, testInfo) => {
  await page.goto('/?e2e=1#/audio/studio')
  await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
  await expect(page.getByTestId('studio-waveform')).toBeVisible(); await idle(page)
  await selected(page, 0.5, 0.6)
  await page.getByRole('button', { name: 'Cut', exact: true }).click(); await idle(page)
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); await idle(page)
  await expect(page.getByLabel('Selection start', { exact: true })).toHaveValue('00:00:00.500')
  await expect(page.getByLabel('Selection end', { exact: true })).toHaveValue('00:00:00.600')
  await selected(page, 0, 12)
  await page.getByRole('button', { name: 'Delete', exact: true }).click(); await idle(page)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:00.000')
  await expect(page.getByRole('button', { name: 'Paste', exact: true })).toBeEnabled()
  await choose(page, 'Insert', 'Silence…')
  const silence = page.getByRole('dialog', { name: 'Insert Silence', exact: true })
  await silence.getByLabel('Duration (seconds)', { exact: true }).fill('0.1')
  await silence.getByLabel('Duration (seconds)', { exact: true }).press('Enter'); await idle(page)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:00.100')
  await page.getByRole('button', { name: 'Paste', exact: true }).click(); await idle(page)
  await expect(page.getByTestId('studio-duration')).toHaveText('00:00:00.200')
  await page.getByRole('button', { name: 'Stop', exact: true }).focus()
  await page.keyboard.press('m')
  await selected(page, 0, 0.1)
  await choose(page, 'Insert', 'Region from selection')
  await page.getByRole('button', { name: 'Regions List', exact: true }).click()
  const regions = page.getByRole('dialog', { name: 'Regions List', exact: true })
  await expect(regions.getByRole('button', { name: 'Select', exact: true })).toHaveCount(2)
  const download = page.waitForEvent('download')
  await regions.getByRole('button', { name: 'Extract regions', exact: true }).click()
  await (await download).saveAs(testInfo.outputPath('region.wav'))
  const bytes = readFileSync(testInfo.outputPath('region.wav'))
  expect(bytes.readUInt32LE(40) / 4).toBe(4410)
})

test('repeated copies reuse storage, file opens deduplicate PCM, clear preserves projects, delete reclaims assets', async ({ page }) => {
  await page.goto('/?e2e=1#/audio/studio')
  const upload = async () => {
    await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
    await expect(page.getByTestId('studio-waveform')).toBeVisible(); await idle(page)
  }
  const slots = () => page.evaluate(async () => {
    const names: string[] = []
    for await (const name of (await navigator.storage.getDirectory() as unknown as { keys(): AsyncIterable<string> }).keys()) if (name.startsWith('swar-studio-')) names.push(name)
    return names
  })
  await upload(); expect((await slots()).length).toBe(1)
  await selected(page, 1, 2)
  for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: 'Copy', exact: true }).click(); await idle(page) }
  expect((await slots()).length).toBe(2)
  await choose(page, 'File', 'Close'); await upload()
  expect((await slots()).length).toBe(2)
  await page.goto('/?e2e=1#/settings')
  await page.getByRole('button', { name: 'Clear local data', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear data', exact: true }).click()
  await expect(page.getByText(/Saved Studio projects, their audio/)).toBeVisible()
  await page.goto('/?e2e=1#/audio/studio')
  for (let i = 0; i < 2; i++) {
    await page.locator('.recent-projects button').first().click(); await idle(page)
    await expect(page.getByTestId('studio-waveform')).toBeVisible()
    await choose(page, 'File', 'Delete project…')
    await page.getByRole('dialog', { name: 'Delete Project', exact: true }).getByRole('button', { name: 'Delete project', exact: true }).click()
    await expect(page.locator('.recent-projects button')).toHaveCount(1 - i)
  }
  expect(await slots()).toEqual(['swar-studio-clipboard'])
})

test.describe('Chrome Android emulation', () => {
  test.use({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' })
  test('toolbars wrap and the EQ window and handles fit the phone', async ({ page }) => {
    await page.goto('/?e2e=1#/audio/studio')
    await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
    await expect(page.getByTestId('studio-waveform')).toBeVisible(); await idle(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await choose(page, 'Process', 'EQ')
    await page.getByRole('menuitem', { name: 'Parametric…', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Parametric EQ', exact: true })
    const bounds = (await dialog.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(412)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(915)
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    const play = (await page.getByRole('button', { name: 'Play All', exact: true }).boundingBox())!
    expect(play.width).toBeGreaterThanOrEqual(40); expect(play.height).toBeGreaterThanOrEqual(40)
    await page.screenshot({ path: resolve('test-fixtures/generated/studio-phone.png'), fullPage: true })
  })
})

test('capture-on-preview checkbox stays checked, captures and uses its new profile', async ({ page }) => {
  await page.goto('/?e2e=1#/audio/studio')
  await page.getByLabel('Open audio file', { exact: true }).setInputFiles(fixture)
  await expect(page.getByTestId('studio-waveform')).toBeVisible(); await idle(page)
  await page.getByRole('button', { name: 'Noise Reduction', exact: true }).click()
  const noise = page.getByRole('dialog', { name: 'Noise Reduction', exact: true })
  await expect(noise.getByRole('button', { name: 'Capture noiseprint', exact: true })).toBeDisabled()
  await noise.getByRole('button', { name: 'Cancel', exact: true }).click()
  await selected(page, 0.05, 0.45)
  await page.getByRole('button', { name: 'Noise Reduction', exact: true }).click()
  const capture = noise.getByLabel('Capture noiseprint from selection', { exact: true })
  await capture.check(); await expect(capture).toBeChecked()
  await noise.getByRole('button', { name: 'Preview', exact: true }).click()
  await expect(noise.getByText('1025 power bins captured locally.')).toBeVisible()
  await expect(capture).not.toBeChecked()
  await expect(page.locator('.transport-hint')).toContainText('Playing')
  await idle(page)
  await page.keyboard.press('Control+a')
  await expect(page.getByLabel('Selection end', { exact: true })).toHaveValue('00:00:12.000')
  await noise.getByRole('button', { name: 'OK', exact: true }).click(); await idle(page)
  await expect(page.getByRole('button', { name: '1. Noise Reduction', exact: true })).toBeVisible()
})
