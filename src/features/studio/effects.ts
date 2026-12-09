import { mixChannels, extractChannels } from '../audio/dsp/channels'
import { biquad, coefficients, filterInPlace, type Biquad } from '../audio/dsp/biquad'
import { analyze, buildSettings, integratedLoudness, restore } from '../audio/dsp'
import { removeDC } from '../audio/dsp/dc'
import { repairClicks, denoiseWithTiming } from '../audio/dsp/studioControls'
import { declip } from '../audio/dsp/declip'
import { denoise } from '../audio/dsp/denoise'
import { audibleRange, dehiss, detectMains } from '../audio/dsp/studioTools'
import { removeHum } from '../audio/dsp/hum'
import { limitTruePeak } from '../audio/dsp/limiter'
import { timeStretch, pitchShift } from '../audio/dsp/wsola'
import { spectralAttenuate, spectralRepair } from '../audio/dsp/spectralEdit'
import type { AudioData } from '../audio/dsp/types'
import { cloneAudio, type EffectOp, type EqBand } from './project'

export function eqCoefficients(band: EqBand, rate: number): Biquad {
  if (band.type !== 'highShelf') return biquad(band.type, rate, band.hz, band.q, band.db)
  const A = 10 ** (band.db / 40),
    w = (2 * Math.PI * Math.min(rate * 0.48, band.hz)) / rate
  const c = Math.cos(w),
    alpha = Math.sin(w) / (2 * band.q),
    t = 2 * Math.sqrt(A) * alpha
  return coefficients(
    A * (A + 1 + (A - 1) * c + t),
    -2 * A * (A - 1 + (A + 1) * c),
    A * (A + 1 + (A - 1) * c - t),
    A + 1 - (A - 1) * c + t,
    2 * (A - 1 - (A + 1) * c),
    A + 1 - (A - 1) * c - t
  )
}
export function responseDb(b: Biquad, hz: number, rate: number): number {
  const w = (2 * Math.PI * hz) / rate,
    c = Math.cos(w),
    s = Math.sin(w),
    c2 = Math.cos(2 * w),
    s2 = Math.sin(2 * w)
  return (
    20 *
    Math.log10(
      Math.hypot(b.b0 + b.b1 * c + b.b2 * c2, b.b1 * s + b.b2 * s2) /
        Math.hypot(1 + b.a1 * c + b.a2 * c2, b.a1 * s + b.a2 * s2)
    )
  )
}
export function fadeWeight(t: number, shape: 'linear' | 'log' | 's'): number {
  return shape === 'log' ? Math.log10(1 + 9 * t) : shape === 's' ? t * t * (3 - 2 * t) : t
}
export function compressorGainDb(
  level: number,
  threshold: number,
  ratio: number,
  knee: number
): number {
  const x = level - threshold,
    slope = 1 / ratio - 1
  if (knee > 0 && Math.abs(x) < knee / 2) return (slope * (x + knee / 2) ** 2) / (2 * knee)
  return x > 0 ? slope * x : 0
}
export function processEffect(
  input: AudioData,
  op: EffectOp,
  progress?: (p: number, stage: string) => void
): AudioData {
  let a = cloneAudio(input)
  const gain = (db: number) => {
    const g = 10 ** (db / 20)
    for (const c of a.channels) for (let i = 0; i < c.length; i++) c[i] *= g
  }
  switch (op.type) {
    case 'silence':
      for (const ch of a.channels) ch.fill(0)
      break
    case 'gain':
      gain(op.db)
      break
    case 'fade':
      for (const c of a.channels)
        for (let i = 0; i < c.length; i++) {
          const t = c.length <= 1 ? 1 : i / (c.length - 1)
          c[i] *= fadeWeight(op.direction === 'in' ? t : 1 - t, op.shape)
        }
      break
    case 'normalize': {
      let peak = 0
      for (const c of a.channels) for (const v of c) peak = Math.max(peak, Math.abs(v))
      const current = op.mode === 'peak' ? 20 * Math.log10(peak) : integratedLoudness(a)
      if (Number.isFinite(current)) gain(Math.min(60, op.target - current))
      break
    }
    case 'eq':
      for (const c of a.channels) {
        if (op.highpass > 0) filterInPlace(c, biquad('highpass', a.sampleRate, op.highpass))
        for (const b of op.bands) filterInPlace(c, eqCoefficients(b, a.sampleRate))
        if (op.lowpass > 0) filterInPlace(c, biquad('lowpass', a.sampleRate, op.lowpass))
      }
      break
    case 'filter':
      for (const c of a.channels) filterInPlace(c, biquad(op.kind, a.sampleRate, op.hz, op.q))
      break
    case 'compress': {
      let envelope = 0
      const attack = Math.exp(-1 / ((a.sampleRate * op.attack) / 1000)),
        release = Math.exp(-1 / ((a.sampleRate * op.release) / 1000))
      for (let i = 0; i < a.channels[0].length; i++) {
        let peak = 0
        for (const c of a.channels) peak = Math.max(peak, Math.abs(c[i]))
        const desired = compressorGainDb(
          20 * Math.log10(Math.max(1e-12, peak)),
          op.threshold,
          op.ratio,
          op.knee
        )
        const smooth = desired < envelope ? attack : release
        envelope = smooth * envelope + (1 - smooth) * desired
        const g = 10 ** ((envelope + op.makeup) / 20)
        for (const c of a.channels) c[i] *= g
      }
      break
    }
    case 'limit':
      limitTruePeak(a, op.ceiling)
      break
    case 'dc':
      removeDC(a)
      break
    case 'dehum':
      removeHum(a, op.base || detectMains(a), op.harmonics, op.q)
      break
    case 'dehiss':
      a = dehiss(a, op.amount)
      break
    case 'autoTrim': {
      const r = audibleRange(a, op.threshold, op.keepMs)
      a.channels = a.channels.map((c) => c.slice(r.start, r.end))
      break
    }
    case 'repair':
      throw new Error('Short repairs require surrounding audio context.')
    case 'declick':
      a.channels = a.channels.map((c) =>
        repairClicks(c, a.sampleRate, op.sensitivity, op.maxMs, op.crackle)
      )
      break
    case 'declip':
      a.channels = a.channels.map((c) => declip(c, a.sampleRate, op.threshold || undefined).audio)
      break
    case 'denoise': {
      if (op.profileRate !== a.sampleRate)
        throw new Error(
          'This noiseprint was captured at a different sample rate. Capture a new one for this recording.'
        )
      const settings = {
        enabled: true,
        profile: Float32Array.from(op.profile, (v) => v * op.sensitivity),
        reductionDb: op.amount,
        smoothing: op.smoothing,
      }
      a =
        op.attackMs === undefined
          ? denoise(a, settings, 'strong')
          : denoiseWithTiming(a, settings, op.attackMs, op.releaseMs ?? 120)
      if (op.residual)
        for (let c = 0; c < a.channels.length; c++)
          for (let i = 0; i < a.channels[c].length; i++)
            a.channels[c][i] = input.channels[c][i] - a.channels[c][i]
      break
    }
    case 'reverse':
      for (const c of a.channels) c.reverse()
      break
    case 'timeStretch':
      a = timeStretch(a, op.factor)
      break
    case 'pitchShift':
      a = pitchShift(a, op.semitones)
      break
    case 'spectralAttenuate':
      a = spectralAttenuate(a, { ...op, start: 0, end: a.channels[0].length }, op.db)
      break
    case 'spectralRepair':
      a = spectralRepair(a, { ...op, start: 0, end: a.channels[0].length })
      break
    case 'channelOp': {
      if (op.action === 'extract') return extractChannels(input, op.indices ?? [])
      if (op.action === 'mixStereo') return mixChannels(input, 2)
      if (op.action === 'mixMono' || (a.channels.length > 2 && op.action === 'monoMix')) return mixChannels(input, 1)
      const left = a.channels[0],
        right = a.channels[1] ?? left
      if (op.action === 'stereo' && a.channels.length === 1) a.channels = [left, left.slice()]
      else if (op.action === 'swap' && a.channels.length === 2) a.channels = [right, left]
      else if (op.action === 'keepL') a.channels = [left]
      else if (op.action === 'keepR') a.channels = [right]
      else if (op.action === 'monoMix')
        a.channels = [Float32Array.from(left, (v, i) => (v + right[i]) / 2)]
      else
        for (let c = 0; c < a.channels.length; c++) {
          const g =
            op.action === 'invert'
              ? -1
              : op.action === 'balance'
              ? c === 0
                ? Math.min(1, 1 - op.value)
                : Math.min(1, 1 + op.value)
              : (op.action === 'gainL' && c === 0) || (op.action === 'gainR' && c === 1)
              ? 10 ** (op.value / 20)
              : 1
          for (let i = 0; i < left.length; i++) a.channels[c][i] *= g
        }
      break
    }
    case 'autoRestore': {
      if (a.channels.length > 2) {
        return { ...a, channels: a.channels.map(ch => processEffect({ sampleRate: a.sampleRate, channels: [ch] }, op, progress).channels[0]) }
      }
      const settings = buildSettings(op.preset, analyze(a), op.intensity)
      if (op.vinyl && op.intensity > 0) {
        settings.declick.enabled = true
        settings.denoise.enabled = true
        settings.hum.enabled = true
        settings.denoise.reductionDb = 6 + 4 * op.intensity
      }
      a = restore(a, settings, progress).audio
      break
    }
  }
  return a
}
