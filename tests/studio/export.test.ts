import { afterEach, expect, it, vi } from 'vitest'
import { parseWav } from '../../src/features/audio/io/wav'
import { statistics } from '../../src/features/audio/dsp/studioTools'
import type { EncodeRequest, EncodeResponse } from '../../src/features/audio/io/encode.worker'

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })
it('sample-rate conversion exports float PCM without a hidden limiter and supports undithered integer output', async () => {
  let encoded: Uint8Array | undefined
  vi.stubGlobal('postMessage', (response: EncodeResponse) => { if (response.type === 'encoded') encoded = response.bytes })
  vi.stubGlobal('onmessage', undefined)
  await import('../../src/features/audio/io/encode.worker')
  const handler = (globalThis as unknown as { onmessage: (event: { data: EncodeRequest }) => void }).onmessage
  const audio = { sampleRate: 48000, channels: [Float32Array.from({ length: 48000 }, (_, i) => 0.99 * Math.sin(2 * Math.PI * 1000 * i / 48000))] }
  handler({ data: { audio, sampleRate: 44100, depth: 32, mono: false } })
  const result = parseWav(encoded!)
  expect(result.channels[0]).toHaveLength(44100)
  expect(statistics(result)[0].peak).toBeGreaterThan(0.98)
  handler({ data: { audio: { sampleRate: 48000, channels: [new Float32Array(32)] }, sampleRate: 48000, depth: 16, mono: false, dither: false } })
  expect(parseWav(encoded!).channels[0]).toEqual(new Float32Array(32))
})
