// Run against Vite dev at 5173: codec fixtures are generated locally by ffmpeg.wasm.
import { chromium } from '@playwright/test'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage(), origin = process.env.AUDIO_TEST_URL ?? 'http://127.0.0.1:5173'
try {
  await page.goto(`${origin}/#/audio/auto`)
  let results
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      results = await page.evaluate(async () => {
    const { getFFmpeg } = await import('/src/lib/ffmpeg.ts'), { decodeAudio } = await import('/src/features/audio/io/decode.ts')
    const ff = await getFFmpeg(), source = 'codec-smoke.wav', bytes = new Uint8Array(await (await fetch('/test-fixtures/generated/audio/clean.wav')).arrayBuffer()), results = []
    await ff.writeFile(source, bytes)
    try {
      for (const [ext, codec] of [['m4a', 'aac'], ['aac', 'aac'], ['ogg', 'libvorbis'], ['opus', 'libopus']]) {
        const target = `codec-smoke.${ext}`, rate = ext === 'opus' ? 48000 : 44100
        try {
          const exit = await ff.exec(['-i', source, '-t', '2', '-ar', String(rate), '-c:a', codec, target])
          if (exit) throw new Error(`${ext} fixture encoding failed (${exit})`)
          const encoded = await ff.readFile(target), decoded = await decodeAudio(new File([encoded], target))
          if (decoded.audio.sampleRate !== rate || !decoded.audio.channels[0].every(Number.isFinite)) throw new Error(`${ext} native-rate decode failed`)
          results.push({ format: ext, rate: decoded.audio.sampleRate, duration: decoded.audio.channels[0].length / rate, warnings: decoded.warnings })
        } finally { await ff.deleteFile(target).catch(() => {}) }
      }
    } finally { await ff.deleteFile(source) }
    return results
      })
      break
    } catch (error) {
      // Vite can reload once when this first worker discovers Mediabunny.
      if (!String(error).includes('Execution context was destroyed') || attempt === 2) throw error
      await page.reload({ waitUntil: 'networkidle' })
    }
  }
  console.log(JSON.stringify(results, null, 2))
} finally { await browser.close() }
