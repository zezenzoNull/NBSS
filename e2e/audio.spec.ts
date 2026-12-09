import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const fixture = (name: string) => resolve('test-fixtures/generated/audio', name)
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe'
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg'

// Independent of the app's WAV parser and DSP. Walk chunks, including odd-byte padding.
function readWav(path: string) {
  const bytes = readFileSync(path)
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
  expect(bytes.toString('ascii', 8, 12)).toBe('WAVE')
  let format = 0, channels = 0, rate = 0, bits = 0, data: Buffer | undefined
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const kind = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4)
    expect(offset + 8 + size).toBeLessThanOrEqual(bytes.length)
    if (kind === 'fmt ') {
      format = bytes.readUInt16LE(offset + 8); channels = bytes.readUInt16LE(offset + 10)
      rate = bytes.readUInt32LE(offset + 12); bits = bytes.readUInt16LE(offset + 22)
    } else if (kind === 'data') data = bytes.subarray(offset + 8, offset + 8 + size)
    offset += 8 + size + (size % 2)
  }
  expect(format).toBe(1) // The test explicitly exports PCM24; input fixture is PCM16.
  expect([16, 24]).toContain(bits)
  expect(channels).toBeGreaterThan(0); expect(rate).toBeGreaterThan(0); expect(data).toBeDefined()
  const pcm = data!, width = bits / 8, frames = pcm.length / width / channels
  expect(Number.isInteger(frames)).toBe(true)
  const samples = new Float64Array(frames)
  let peak = 0
  for (let frame = 0; frame < frames; frame++) for (let channel = 0; channel < channels; channel++) {
    const at = (frame * channels + channel) * width
    const value = pcm.readIntLE(at, width) / 2 ** (bits - 1)
    peak = Math.max(peak, Math.abs(value)); samples[frame] += value / channels
  }
  return { rate, channels, duration: frames / rate, peak, samples }
}

// Hissy-old has music throughout, so full-band quiet-frame RMS is not a noise-only
// measurement. Estimate its hiss floor above 8 kHz, beyond the fixture's 5 kHz
// low-pass musical content: median Hann-windowed periodogram power, 8–20 kHz.
// This is a fixture-specific regression metric, not a perceptual quality score.
function hissFloorDb(samples: Float64Array, rate: number) {
  const size = 1024, powers: number[] = []
  for (let frame = 1; frame <= 24; frame++) {
    const start = Math.floor((samples.length - size) * frame / 25)
    for (let bin = Math.ceil(8000 * size / rate); bin <= Math.floor(Math.min(20000, rate / 2) * size / rate); bin += 4) {
      let re = 0, im = 0, windowPower = 0
      for (let i = 0; i < size; i++) {
        const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)), phase = 2 * Math.PI * bin * i / size
        re += samples[start + i] * window * Math.cos(phase)
        im -= samples[start + i] * window * Math.sin(phase); windowPower += window * window
      }
      powers.push((re * re + im * im) / (size * windowPower))
    }
  }
  powers.sort((a, b) => a - b)
  return 10 * Math.log10(Math.max(1e-30, powers[Math.floor(powers.length / 2)]))
}

async function prepare(page: Page) {
  // Video's ?e2e=1 bypasses its picker; the audio saver has no such flag.
  // Disable only the OS picker to exercise the real shared <a download> fallback.
  await page.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }) })
  await page.goto('./?e2e=1#/audio/auto')
  await page.locator('input[type=file]').first().setInputFiles(fixture('hissy-old.wav'))
  await expect(page.locator('[data-applied-preset="balanced"]')).toBeVisible({ timeout: 120_000 })
  await expect(page.getByRole('button', { name: 'Cancel restoration', exact: true })).toHaveCount(0)
}

async function downloadAudio(page: Page, info: TestInfo, format: 'wav' | 'mp3' | 'flac') {
  await page.getByLabel('Format', { exact: true }).selectOption(format)
  if (format !== 'mp3') await page.getByLabel('Bit depth', { exact: true }).selectOption('24')
  await page.getByRole('button', { name: /Prepare (export|again)/ }).click()
  const save = page.getByRole('button', { name: /^Save file/ })
  await expect(save).toBeVisible({ timeout: 120_000 })
  const pending = page.waitForEvent('download')
  await save.click()
  const download = await pending, path = info.outputPath(`restored.${format}`)
  expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`))
  await download.saveAs(path)
  expect(await download.failure()).toBeNull()
  return path
}

test.beforeAll(() => {
  if (!existsSync(fixture('hissy-old.wav')) || !existsSync(fixture('corrupt.wav')))
    execFileSync(process.execPath, ['scripts/gen-audio-fixtures.mjs'], { stdio: 'inherit' })
})

test('audio: detects damage, applies presets, plays A/B, and downloads a restored WAV', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await prepare(page)
  for (const issue of ['Hiss', 'Hum', 'Clicks']) await expect(page.getByText(issue, { exact: true })).toBeVisible()
  for (const preset of ['gentle', 'strong', 'balanced']) {
    const button = page.getByRole('button', { name: preset[0].toUpperCase() + preset.slice(1), exact: true })
    await button.click(); await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator(`[data-applied-preset="${preset}"]`)).toBeVisible({ timeout: 120_000 })
    await expect(page.getByRole('button', { name: 'Cancel restoration', exact: true })).toHaveCount(0)
  }
  await expect(page.getByLabel('Match loudness', { exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Play comparison', exact: true }).click()
  await expect.poll(async () => Number(await page.getByLabel('Playback position', { exact: true }).inputValue())).toBeGreaterThan(0)
  for (const side of ['A', 'B']) {
    const button = page.getByRole('button', { name: new RegExp(`^${side} . (Original|Restored)$`) })
    await button.click(); await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: 'Pause comparison', exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Pause comparison', exact: true }).click()
  const output = readWav(await downloadAudio(page, info, 'wav')), input = readWav(fixture('hissy-old.wav'))
  expect(output.rate).toBe(input.rate); expect(output.channels).toBe(input.channels)
  expect(Math.abs(output.duration - input.duration)).toBeLessThanOrEqual(0.01)
  expect(output.peak).toBeGreaterThan(0); expect(output.peak).toBeLessThan(1)
  const inputFloorDb = hissFloorDb(input.samples, input.rate), outputFloorDb = hissFloorDb(output.samples, output.rate)
  const measurement = { inputDuration: input.duration, outputDuration: output.duration, sampleRate: output.rate, peakDbfs: 20 * Math.log10(output.peak), inputHissFloorDb: inputFloorDb, outputHissFloorDb: outputFloorDb }
  writeFileSync(info.outputPath('audio-measurement.json'), JSON.stringify(measurement, null, 2))
  console.log(`AUDIO_MEASUREMENT ${JSON.stringify(measurement)}`)
  expect(outputFloorDb).toBeLessThan(inputFloorDb)
  expect(errors).toEqual([])
})

test('audio: MP3 and FLAC exports contain decodable audio at the native rate', async ({ page }, info) => {
  await prepare(page)
  for (const format of ['mp3', 'flac'] as const) {
    const path = await downloadAudio(page, info, format)
    const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
    expect(probe.streams).toHaveLength(1)
    expect(probe.streams[0].codec_name).toBe(format)
    expect(Number(probe.streams[0].sample_rate)).toBe(44100)
    expect(probe.streams[0].channels).toBe(1)
    // MP3 includes encoder delay/padding; exact ±10 ms applies to WAV only.
    expect(Math.abs(Number(probe.format.duration) - 12)).toBeLessThan(format === 'mp3' ? 0.15 : 0.01)
    execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { stdio: 'pipe' })
    writeFileSync(info.outputPath(`${format}-probe.json`), JSON.stringify(probe, null, 2))
  }
})

test('audio: corrupt recording gets a friendly error and import remains usable', async ({ page }) => {
  await page.goto('./?e2e=1#/audio/auto')
  const input = page.locator('input[type=file]').first()
  await input.setInputFiles(fixture('corrupt.wav'))
  await expect(page.getByText(/This recording could not be opened.*corrupt or use an unsupported codec/)).toBeVisible({ timeout: 120_000 })
  await expect(page.getByRole('heading', { name: 'Export restoration' })).toHaveCount(0)
  await expect(input).toBeEnabled()
  await input.setInputFiles(fixture('hissy-old.wav'))
  await expect(page.locator('[data-applied-preset="balanced"]')).toBeVisible({ timeout: 120_000 })
})
