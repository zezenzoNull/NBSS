import type { AudioData } from '../../src/features/audio/dsp/types'
export function seeded(seed = 1234567) { return () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296 } }
export function tone(rate: number, sec: number, hz = 997, amplitude = 0.2): Float32Array { return Float32Array.from({ length: Math.round(rate * sec) }, (_, i) => amplitude * Math.sin(2 * Math.PI * hz * i / rate)) }
export function stereo(x: Float32Array, sampleRate = 44100): AudioData { return { sampleRate, channels: [x, x.slice()] } }
export function rms(x: ArrayLike<number>): number { let sum = 0; for (let i = 0; i < x.length; i++) sum += x[i] ** 2; return Math.sqrt(sum / x.length) }
export function error(x: Float32Array, y: Float32Array, skip = 0): number { let e = 0; for (let i = skip; i < x.length - skip; i++) e += (x[i] - y[i]) ** 2; return Math.sqrt(e / (x.length - 2 * skip)) }
export function amplitude(x: Float32Array, rate: number, hz: number, start = 0): number { let re = 0, im = 0; for (let i = start; i < x.length; i++) { re += x[i] * Math.cos(2 * Math.PI * hz * i / rate); im += x[i] * Math.sin(2 * Math.PI * hz * i / rate) }; return 2 * Math.hypot(re, im) / (x.length - start) }
