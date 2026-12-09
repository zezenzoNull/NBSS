import { useEffect, useState, type PointerEvent } from 'react'
import type { EditOp, EffectOp, EqBand, SampleRange } from './project'
import { eqCoefficients, responseDb, compressorGainDb } from './effects'
import { biquad } from '../audio/dsp/biquad'
import ClassicDialog, { ClassicButton } from './ClassicDialog'

export type EffectKind = EffectOp['type'] | 'insertSilence'
type Values = Record<string, number | string | boolean>
type Option = string | { value: string; label: string }
type Field = {
  key: string
  label: string
  value: number | string | boolean
  min?: number
  max?: number
  step?: number
  options?: Option[]
}
interface Definition {
  title: string
  fields: Field[]
  presets: { name: string; values: Values }[]
  help: string
}
const number = (
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step = 1
): Field => ({ key, label, value, min, max, step })
const choice = (key: string, label: string, value: string, options: Option[]): Field => ({
  key,
  label,
  value,
  options,
})
const optionLabels: Record<string, string> = {"peak":"Peak level","lufs":"Loudness (LUFS)","in":"Fade in","out":"Fade out","linear":"Linear","log":"Logarithmic","s":"Smooth (S-curve)","highpass":"High-pass (remove rumble)","lowpass":"Low-pass (remove hiss)","swap":"Swap left and right","monoMix":"Mix to mono","balance":"Pan / balance","gainL":"Left channel volume","gainR":"Right channel volume","invert":"Invert polarity","keepL":"Keep left channel only","keepR":"Keep right channel only","stereo":"Make stereo","gentle":"Gentle","balanced":"Balanced","strong":"Strong"}
const labelOption = (value: string): Option => ({ value, label: optionLabels[value] ?? value })
const bands: EqBand[] = [
  { type: 'lowShelf', hz: 100, db: 0, q: 0.707 },
  { type: 'peak', hz: 350, db: 0, q: 1 },
  { type: 'peak', hz: 1000, db: 0, q: 1 },
  { type: 'peak', hz: 3500, db: 0, q: 1 },
  { type: 'highShelf', hz: 8000, db: 0, q: 0.707 },
]
export function definition(kind: EffectKind, channels = 2): Definition {
  const common = {
    presets: [{ name: 'Default', values: {} }],
    help: 'Processing uses the selection, or the whole file when no range is selected. Preview does not change history. OK commits the edit. Undo is always available.',
  }
  switch (kind) {
    case 'gain':
      return {
        ...common,
        title: 'Volume',
        fields: [number('db', 'Gain (dB)', 0, -60, 24, 0.1)],
        presets: [
          { name: 'Unity gain', values: { db: 0 } },
          { name: 'Boost by 3 dB', values: { db: 3 } },
          { name: 'Reduce by 6 dB', values: { db: -6 } },
        ],
      }
    case 'normalize':
      return {
        ...common,
        title: 'Normalize',
        fields: [
          choice('mode', 'Normalize to', 'peak', ['peak', 'lufs'].map(labelOption)),
          number('target', 'Target (dBFS / LUFS)', -1, -40, 0, 0.1),
        ],
        presets: [
          { name: 'Peak −1 dBFS', values: { mode: 'peak', target: -1 } },
          { name: 'Music −16 LUFS', values: { mode: 'lufs', target: -16 } },
        ],
        help: 'Peak normalization changes gain without limiting. LUFS uses the existing BS.1770 meter and may create peaks above 0 dBFS. Use Limiter afterwards; listen to the result.',
      }
    case 'fade':
      return {
        ...common,
        title: 'Fade',
        fields: [
          choice('direction', 'Direction', 'in', ['in', 'out'].map(labelOption)),
          choice('shape', 'Curve', 'linear', ['linear', 'log', 's'].map(labelOption)),
        ],
        presets: [
          { name: 'Linear fade in', values: { direction: 'in', shape: 'linear' } },
          { name: 'Smooth fade out', values: { direction: 'out', shape: 's' } },
        ],
      }
    case 'eq':
      return {
        ...common,
        title: 'Parametric EQ',
        fields: [
          ...bands.flatMap((b, i) => [
            number(`hz${i}`, `${i + 1}. ${b.type === 'lowShelf' ? 'Low shelf' : b.type === 'highShelf' ? 'High shelf' : 'Peak band'} - Hz`, b.hz, 20, 20000),
            number(`db${i}`, `Band ${i + 1} gain (dB)`, b.db, -18, 18, 0.1),
            number(`q${i}`, `Band ${i + 1} Q`, b.q, 0.1, 10, 0.01),
          ]),
          number('hp', 'High-pass (0 = off)', 0, 0, 2000),
          number('lp', 'Low-pass (0 = off)', 0, 0, 22000),
        ],
        presets: [
          { name: 'Flat', values: {} },
          { name: 'Warm vocal', values: { db0: 1.5, db1: -1, db3: 1, hp: 45 } },
          { name: 'Old record', values: { hp: 65, lp: 9000, db4: -2 } },
        ],
        help: 'Drag the five graph handles to set frequency and gain. Numeric controls also set Q. Shelves use RBJ biquads; filters and all five bands are combined. Frequencies are clamped below Nyquist.',
      }
    case 'filter':
      return {
        ...common,
        title: 'Filter',
        fields: [
          choice('kind', 'Filter', 'highpass', ['highpass', 'lowpass'].map(labelOption)),
          number('hz', 'Cutoff (Hz)', 60, 10, 20000),
          number('q', 'Q', 0.707, 0.1, 10, 0.01),
        ],
      }
    case 'compress':
      return {
        ...common,
        title: 'Compressor',
        fields: [
          number('threshold', 'Threshold (dBFS)', -18, -60, 0),
          number('ratio', 'Ratio', 2, 1, 20, 0.1),
          number('attack', 'Attack (ms)', 15, 0.1, 500, 0.1),
          number('release', 'Release (ms)', 250, 1, 3000),
          number('makeup', 'Makeup (dB)', 0, -12, 24, 0.1),
          number('knee', 'Soft knee (dB)', 6, 0, 24),
        ],
        presets: [
          { name: 'Gentle music', values: {} },
          { name: 'Firm control', values: { ratio: 4, threshold: -15, attack: 5, makeup: 2 } },
        ],
      }
    case 'limit':
      return {
        ...common,
        title: 'Limiter',
        fields: [number('ceiling', 'True-peak ceiling (dBTP)', -1, -12, -0.1, 0.1)],
        help: 'Linked 5 ms lookahead limiter, followed by four-phase FIR true-peak safety verification. This is an approximation, not a certified meter.',
      }
    case 'denoise':
      return {
        ...common,
        title: 'Noise Reduction',
        fields: [
          number('amount', 'Reduce noise by (dB)', 6, 0, 16, 0.5),
          choice('mode', 'Noise reduction type', 'Mode 1', [
            'Mode 0',
            'Mode 1',
            'Mode 2',
            'Mode 3',
          ]),
          number('sensitivity', 'Sensitivity', 1, 0.25, 4, 0.05),
          number('smoothing', 'Smoothing', 0.8, 0, 0.99, 0.01),
          number('attackMs', 'Attack (ms)', 10, 0.1, 500, 0.1),
          number('releaseMs', 'Release (ms)', 120, 1, 2000),
          {
            key: 'residual',
            label: 'Keep residual output (listen to removed noise)',
            value: false,
          },
        ],
        presets: [
          { name: 'Reduce noise by 6 dB', values: { amount: 6, smoothing: 0.8 } },
          { name: 'Reduce noise by 12 dB', values: { amount: 12, smoothing: 0.9 } },
          {
            name: 'Old record hiss',
            values: { amount: 8, sensitivity: 1.2, mode: 'Mode 2', smoothing: 0.92 },
          },
        ],
        help: 'Select a noise-only pause, click Capture noiseprint, then press Ctrl+A (the dialog stays open) and click OK. Modes vary temporal smoothing: 0 fast, 1 normal, 2 smooth, 3 strongest smoothing. Strong reduction can damage vocals. Residual output commits the removed noise if enabled.',
      }
    case 'declick':
      return {
        ...common,
        title: 'Click and Crackle Removal',
        fields: [
          number('sensitivity', 'Find and remove clicks — sensitivity', 0.5, 0, 1, 0.01),
          number('maxMs', 'Shape of clicks — maximum width (ms)', 2.5, 0.1, 2.5, 0.1),
          number('crackle', 'Remove crackle level', 0, 0, 1, 0.01),
        ],
        presets: [
          { name: 'Light clicks', values: { sensitivity: 0.35 } },
          { name: 'Clicks and crackle', values: { sensitivity: 0.7, crackle: 0.5 } },
        ],
        help: 'AR residual detection and LSAR interpolation repair isolated gaps up to 2.5 ms. Width limits which detected gaps are repaired. Crackle runs a second, more sensitive blended pass. Wider pops may remain. Higher sensitivity may soften musical attacks; check Preview.',
      }
    case 'dehiss':
      return { ...common, title: 'DeHiss', fields: [number('amount', 'Hiss reduction (dB)', 3, 0, 6, 0.5)], help: 'Gentle broadband hiss reduction estimates its own noise floor and protects stable musical harmonics. No noiseprint is needed. Preview for softened attacks.' }
    case 'autoTrim':
      return { ...common, title: 'Auto Trim / Crop', fields: [number('threshold', 'Silence threshold (dBFS)', -50, -90, -10), number('keepMs', 'Keep padding (ms)', 50, 0, 2000)], help: 'Remove leading and trailing samples below the threshold. Keeps the chosen padding. Undo restores the full file.' }
    case 'repair':
      return { ...common, title: 'Repair', fields: [choice('mode', 'Repair method', 'interpolate', [{ value: 'other', label: 'Copy Other Channel' }, { value: 'interpolate', label: 'Interpolate' }, { value: 'replace', label: 'Replace from preceding audio' }]), choice('channel', 'Destination channel', '0', channels === 1 ? [{value:'0',label:'Mono'}] : channels === 2 ? [{value:'0',label:'Left'},{value:'1',label:'Right'}] : Array.from({length:channels}, (_,c) => ({value:String(c),label:'Ch '+(c+1)})))], help: 'Select up to 50 ms, with clean audio on both sides. Copy Other Channel copies the opposite stereo channel. Interpolate joins the boundary samples. Replace copies the same length of preceding audio.' }
    case 'declip':
      return {
        ...common,
        title: 'Clipped Peak Restoration',
        fields: [{ key: 'autoThreshold', label: 'Detect flattened peak level automatically', value: true }, number('threshold', 'Clipping threshold (linear)', 0.999, 0.1, 1, 0.001)],
        help: 'Constrained LSAR reconstructs short flat peaks. Set the threshold at the clipped plateau. Long clipped runs and file boundaries are deliberately left alone. Lost peaks are approximate.',
      }
    case 'dehum':
      return {
        ...common,
        title: 'Hum Removal',
        fields: [
          choice('base', 'Mains frequency', '0', [{ value: '0', label: 'Auto-detect 50 / 60 Hz' }, { value: '50', label: '50 Hz' }, { value: '60', label: '60 Hz' }]),
          number('harmonics', 'Harmonics', 6, 1, 8),
          number('q', 'Notch Q', 40, 10, 100),
        ],
        help: 'Only harmonics confirmed by the existing hum detector receive notches. Broad musical bass should stay intact; undetected or drifting hum may remain.',
      }
    case 'silence':
      return { ...common, title: 'Silence', fields: [], help: 'Replace the enabled channels in the selection with true silence.' }
    case 'dc':
      return {
        ...common,
        title: 'DC Offset Removal',
        fields: [],
        help: 'Remove DC using a 5 Hz high-pass for long selections, or mean subtraction for selections under one second.',
      }
    case 'channelOp':
      return {
        ...common,
        title: 'Channel Converter',
        fields: [
          choice('action', 'Operation', channels === 1 ? 'invert' : 'swap', (channels === 1 ? ['invert', 'stereo'] : [
            'swap',
            'monoMix',
            'balance',
            'gainL',
            'gainR',
            'invert',
            'keepL',
            'keepR',
          ]).map(labelOption)),
          number('value', 'Balance (−1…1) or channel gain (dB)', 0, -24, 24, 0.1),
        ],
        help: 'Balance −1 = left, +1 = right; values are clamped to that range. Per-channel gain uses dB. Changes to channel count process the whole file.',
      }
    case 'timeStretch':
      return {
        ...common,
        title: 'Time Stretch',
        fields: [number('percent', 'New length (%) — pitch preserved', 150, 50, 200, 1)],
        help: 'Linked-channel WSOLA keeps pitch while changing duration. Short transients and dense polyphonic music can smear; this is not a neural stretch engine.',
      }
    case 'pitchShift':
      return {
        ...common,
        title: 'Pitch Shift',
        fields: [number('semitones', 'Pitch (semitones)', 0, -12, 12, 0.1)],
        help: 'WSOLA followed by bandlimited resampling changes pitch and preserves sample count. Formants change with pitch.',
      }
    case 'reverse':
      return { ...common, title: 'Reverse', fields: [] }
    case 'spectralAttenuate':
      return {
        ...common,
        title: 'Attenuate Spectral Selection',
        fields: [number('db', 'Attenuation (dB)', -24, -80, 0, 0.5)],
        help: 'Drag a rectangle in the spectrogram first. Soft time and frequency edges reduce ringing. The preview retains surrounding audio context.',
      }
    case 'spectralRepair':
      return {
        ...common,
        title: 'Spectral Repair',
        fields: [],
        help: 'Replace the selected spectral magnitudes using surrounding time frames and phase predictions. Use a short rectangle around a burst, with clean audio on both sides. Wide gaps cannot be recovered faithfully.',
      }
    case 'insertSilence':
      return {
        ...common,
        title: 'Insert Silence',
        fields: [number('seconds', 'Duration (seconds)', 1, 0.001, 3600, 0.001)],
      }
    case 'autoRestore':
      return {
        ...common,
        title: 'Auto Restore',
        fields: [
          choice('preset', 'Restoration preset', 'balanced', ['gentle', 'balanced', 'strong'].map(labelOption)),
          number('intensity', 'Intensity (%)', 75, 0, 100),
          { key: 'vinyl', label: 'Vinyl chain (clicks, hiss and mains)', value: false },
        ],
        presets: [
          { name: 'Balanced restoration', values: {} },
          { name: 'Vinyl restoration', values: { preset: 'strong', intensity: 65, vinyl: true } },
          { name: 'Gentle preservation', values: { preset: 'gentle', intensity: 60 } },
        ],
        help: 'Local signal analysis selects DC, click, hum, noise, EQ and loudness settings using the existing restoration engine. The Vinyl chain always enables click and hiss processing, plus detected-harmonic mains notches. No AI service or model is used.',
      }
  }
}
export function makeEffect(
  kind: EffectKind,
  v: Values,
  range: SampleRange,
  rate: number,
  profile: number[],
  spectral: { lowHz: number; highHz: number; size: number }
): EditOp {
  const n = (key: string) => Number(v[key]),
    text = (key: string) => String(v[key])
  switch (kind) {
    case 'gain':
      return { ...range, type: kind, db: n('db') }
    case 'fade':
      return {
        ...range,
        type: kind,
        direction: text('direction') as 'in' | 'out',
        shape: text('shape') as 'linear' | 'log' | 's',
      }
    case 'normalize':
      return { ...range, type: kind, mode: text('mode') as 'peak' | 'lufs', target: n('target') }
    case 'eq':
      return {
        ...range,
        type: kind,
        bands: bands.map((b, i) => ({ ...b, hz: n(`hz${i}`), db: n(`db${i}`), q: n(`q${i}`) })),
        highpass: n('hp'),
        lowpass: n('lp'),
      }
    case 'filter':
      return {
        ...range,
        type: kind,
        kind: text('kind') as 'highpass' | 'lowpass',
        hz: n('hz'),
        q: n('q'),
      }
    case 'compress':
      return {
        ...range,
        type: kind,
        threshold: n('threshold'),
        ratio: n('ratio'),
        attack: n('attack'),
        release: n('release'),
        makeup: n('makeup'),
        knee: n('knee'),
      }
    case 'limit':
      return { ...range, type: kind, ceiling: n('ceiling') }
    case 'denoise':
      return {
        ...range,
        type: kind,
        profile,
        profileRate: rate,
        attackMs: n('attackMs'),
        releaseMs: n('releaseMs'),
        amount: n('amount'),
        sensitivity: n('sensitivity'),
        smoothing: Math.min(0.99, n('smoothing') + (Number(text('mode').at(-1)) - 1) * 0.04),
        residual: !!v.residual,
      }
    case 'declick':
      return {
        ...range,
        type: kind,
        sensitivity: n('sensitivity'),
        maxMs: n('maxMs'),
        crackle: n('crackle'),
      }
    case 'dehiss':
      return { ...range, type: kind, amount: n('amount') }
    case 'autoTrim':
      return { ...range, type: kind, threshold: n('threshold'), keepMs: n('keepMs') }
    case 'repair':
      return { ...range, type: kind, mode: text('mode') as 'other' | 'interpolate' | 'replace', channel: n('channel') }
    case 'declip':
      return { ...range, type: kind, threshold: v.autoThreshold ? 0 : n('threshold') }
    case 'dehum':
      return {
        ...range,
        type: kind,
        base: n('base') as 0 | 50 | 60,
        harmonics: n('harmonics'),
        q: n('q'),
      }
    case 'silence':
    case 'dc':
    case 'reverse':
      return { ...range, type: kind }
    case 'channelOp':
      return {
        ...range,
        type: kind,
        action: text('action') as Extract<EffectOp, { type: 'channelOp' }>['action'],
        value: text('action') === 'balance' ? Math.max(-1, Math.min(1, n('value'))) : n('value'),
      }
    case 'timeStretch':
      return { ...range, type: kind, factor: n('percent') / 100 }
    case 'pitchShift':
      return { ...range, type: kind, semitones: n('semitones') }
    case 'autoRestore':
      return {
        ...range,
        type: kind,
        preset: text('preset') as 'gentle' | 'balanced' | 'strong',
        intensity: n('intensity') / 100,
        vinyl: !!v.vinyl,
      }
    case 'insertSilence':
      return {
        type: kind,
        start: range.start,
        frames: Math.round(n('seconds') * rate),
        boundaryFade: false,
      }
    case 'spectralAttenuate':
      return {
        ...range,
        type: kind,
        lowHz: spectral.lowHz,
        highHz: spectral.highHz,
        fftSize: spectral.size,
        db: n('db'),
      }
    case 'spectralRepair':
      return {
        ...range,
        type: kind,
        lowHz: spectral.lowHz,
        highHz: spectral.highHz,
        fftSize: spectral.size,
      }
  }
}
function EffectGraph({
  kind,
  values,
  rate,
  profile,
  onChange,
}: {
  kind: EffectKind
  values: Values
  rate: number
  profile: number[]
  onChange: (v: Values) => void
}) {
  const v = (key: string) => Number(values[key])
  const [dragging, setDragging] = useState(-1)
  let path = ''
  for (let x = 0; x <= 320; x++) {
    let y = 55
    if (kind === 'eq') {
      const hz = 20 * (rate / 40) ** (x / 320)
      let db = bands.reduce(
        (sum, b, i) =>
          sum +
          responseDb(
            eqCoefficients({ ...b, hz: v(`hz${i}`), db: v(`db${i}`), q: v(`q${i}`) }, rate),
            hz,
            rate
          ),
        0
      )
      if (v('hp') > 0) db += responseDb(biquad('highpass', rate, v('hp')), hz, rate)
      if (v('lp') > 0) db += responseDb(biquad('lowpass', rate, v('lp')), hz, rate)
      y = 55 - db * 2
    } else if (kind === 'compress') {
      const db = -60 + (x / 320) * 60
      y =
        105 -
        ((db + compressorGainDb(db, v('threshold'), v('ratio'), v('knee')) + v('makeup') + 60) /
          60) *
          100
    } else if (profile.length) {
      const k = Math.min(
        profile.length - 1,
        Math.round(((20 * (rate / 40) ** (x / 320)) / (rate / 2)) * (profile.length - 1))
      )
      y = 10 - 10 * Math.log10(Math.max(1e-12, (profile[k] * 8) / ((profile.length - 1) * 2) ** 2))
    }
    path += `${x ? 'L' : 'M'}${x},${Math.max(0, Math.min(110, y)).toFixed(2)}`
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (dragging < 0) return
    const ctm = e.currentTarget.getScreenCTM()
    if (!ctm) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    const x = Math.max(0, Math.min(1, p.x / 320)), y = Math.max(0, Math.min(110, p.y))
    onChange({
      [`hz${dragging}`]: Math.round(20 * (rate / 40) ** x),
      [`db${dragging}`]: Math.round(Math.max(-18, Math.min(18, (55 - y) / 2)) * 10) / 10,
    })
  }
  return (
    <svg
      className="effect-graph"
      viewBox="0 0 320 110"
      aria-label={
        kind === 'eq'
          ? 'EQ response curve, drag band handles'
          : kind === 'compress'
          ? 'Compressor transfer curve'
          : 'Captured noiseprint spectrum'
      }
      onPointerMove={move}
      onPointerUp={() => setDragging(-1)}
      onPointerCancel={() => setDragging(-1)}
    >
      <rect width="320" height="110" fill="#fff" />
      {[20, 55, 90].map((y) => (
        <path key={y} d={`M0 ${y}H320`} stroke="#ddd" />
      ))}
      <path d={path} stroke="#000080" strokeWidth="1.5" fill="none" />
      {kind === 'eq' &&
        bands.map((_, i) => (
          <circle
            key={i}
            cx={(Math.log(v(`hz${i}`) / 20) / Math.log(rate / 40)) * 320}
            cy={55 - v(`db${i}`) * 2}
            r="5"
            fill="#f7dc75"
            stroke="#444"
            onPointerDown={(e) => {
              setDragging(i)
              e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId)
            }}
          />
        ))}
    </svg>
  )
}
export default function EffectDialog({
  kind,
  initialPreset = 0,
  range,
  rate,
  profile,
  spectral,
  busy,
  onCapture,
  canCapture,
  channelCount,
  onClose,
  onCommit,
  onPreview,
  onBypass,
}: {
  kind: EffectKind
  initialPreset?: number
  range: SampleRange
  rate: number
  profile: number[]
  spectral: { lowHz: number; highHz: number; size: number }
  busy: boolean
  onCapture: () => Promise<string | undefined>
  canCapture: boolean
  channelCount: number
  onClose: () => void
  onCommit: (op: EditOp) => void
  onPreview: (op: EditOp, bypass: boolean) => void
  onBypass: (value: boolean) => void
}) {
  const def = definition(kind, channelCount),
    defaults = Object.fromEntries(def.fields.map((f) => [f.key, f.value]))
  const [values, setValues] = useState<Values>({
      ...defaults,
      ...def.presets[initialPreset].values,
    }),
    [bypass, setBypass] = useState(false),
    [help, setHelp] = useState(false)
  const [captureNext, setCaptureNext] = useState(false)
  const [afterCapture, setAfterCapture] = useState<'preview' | 'commit'>()
  const [preset, setPreset] = useState(String(initialPreset)),
    [error, setError] = useState('')
  const change = (v: Values) => {
    setValues((p) => ({ ...p, ...v }))
    setPreset('custom')
  }
  const operation = () => makeEffect(kind, values, range, rate, profile, spectral)
  const visibleFields = def.fields
    .filter((field) => !(kind === 'declip' && field.key === 'threshold' && values.autoThreshold))
    .filter(
      (field) =>
        kind !== 'channelOp' ||
        field.key !== 'value' ||
        ['balance', 'gainL', 'gainR'].includes(String(values.action))
    )
    .map((field) =>
      kind === 'channelOp' && field.key === 'value' && values.action === 'balance'
        ? { ...field, label: 'Balance (−1 left, +1 right)', min: -1, max: 1, step: 0.01 }
        : field
    )
  const validate = (captured = false) => {
    for (const field of def.fields)
      if (typeof field.value === 'number') {
        const n = Number(values[field.key])
        if (!Number.isFinite(n) || n < field.min! || n > field.max!) {
          setError(`Check ${field.label}.`)
          return false
        }
      }
    if (kind === 'denoise' && !profile.length && !captured) {
      setError('Capture a noiseprint from a noise-only selection first.')
      return false
    }
    setError('')
    return true
  }
  const submit = async (preview: boolean) => {
    if (kind === 'denoise' && captureNext) {
      const message = await onCapture()
      if (message) { setError(message); return }
      setCaptureNext(false)
      // Wait for the parent's captured profile, rather than processing with stale props.
      setAfterCapture(preview ? 'preview' : 'commit')
      return
    }
    if (!validate()) return
    if (preview) onPreview(operation(), bypass)
    else onCommit(operation())
  }
  useEffect(() => {
    if (!afterCapture || busy || !profile.length) return
    setAfterCapture(undefined)
    if (afterCapture === 'preview') onPreview(operation(), bypass)
    else onCommit(operation())
    // The capture transition reads the newly published profile exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [afterCapture, busy, profile])
  return (
    <ClassicDialog title={def.title} onClose={onClose} wide={kind === 'eq'} modeless>
      <form className="process-dialog" onSubmit={(e) => { e.preventDefault(); if (!busy) void submit(false) }}>
        <div className="process-settings">
          <label className="preset-label">
            Preset:{' '}
            <select
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value)
                setValues({ ...defaults, ...def.presets[+e.target.value].values })
              }}
            >
              {def.presets.map((p, i) => (
                <option value={i} key={p.name}>
                  {p.name}
                </option>
              ))}
              <option disabled value="custom">
                Custom
              </option>
            </select>
          </label>
          <fieldset>
            <legend>Process settings</legend>
            {kind === 'denoise' && (
              <div className="noise-capture">
                <label>
                  <input
                    type="checkbox"
                    checked={captureNext}
                    disabled={busy || !canCapture}
                    onChange={(e) => setCaptureNext(e.target.checked)}
                  />{' '}
                  Capture noiseprint from selection
                </label>
                <ClassicButton
                  disabled={busy || !canCapture}
                  onClick={async () => { setError((await onCapture()) ?? ''); setCaptureNext(false) }}
                >
                  Capture noiseprint
                </ClassicButton>
                <p>
                  {!canCapture ? 'Select a noise-only pause on the waveform first.' : profile.length
                    ? `${profile.length} power bins captured locally.`
                    : 'No noiseprint. Select a noise-only pause.'}
                </p>
              </div>
            )}
            <div className={kind === 'eq' ? 'eq-fields' : ''}>
              {visibleFields.map((field) => (
                <label className="parameter" key={field.key}>
                  <span>{field.label}</span>
                  {field.options ? (
                    <select
                      value={String(values[field.key])}
                      onChange={(e) => change({ [field.key]: e.target.value })}
                    >
                      {field.options.map((o) => (
                        <option key={typeof o === 'string' ? o : o.value} value={typeof o === 'string' ? o : o.value}>{typeof o === 'string' ? o : o.label}</option>
                      ))}
                    </select>
                  ) : typeof field.value === 'boolean' ? (
                    <input
                      type="checkbox"
                      checked={!!values[field.key]}
                      onChange={(e) => change({ [field.key]: e.target.checked })}
                    />
                  ) : (
                    <span className="numeric-parameter">
                      <input
                        aria-label={`${field.label} slider`}
                        type="range"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={Number(values[field.key])}
                        onChange={(e) => change({ [field.key]: +e.target.value })}
                      />
                      <input
                        aria-label={field.label}
                        type="number"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={Number(values[field.key])}
                        onChange={(e) => change({ [field.key]: +e.target.value })}
                      />
                    </span>
                  )}
                </label>
              ))}
            </div>
            {!def.fields.length && (
              <p>Apply to the selected range. Preview to audition before committing.</p>
            )}
          </fieldset>
          {(kind === 'eq' || kind === 'compress' || kind === 'denoise') && (
            <EffectGraph
              kind={kind}
              values={values}
              rate={rate}
              profile={profile}
              onChange={change}
            />
          )}
          <p className="process-range">
            Range: {range.start.toLocaleString()} – {range.end.toLocaleString()} samples (
            {((range.end - range.start) / rate).toFixed(3)} s)
          </p>
          <label>
            <input
              type="checkbox"
              checked={bypass}
              onChange={(e) => {
                setBypass(e.target.checked)
                onBypass(e.target.checked)
              }}
            />{' '}
            Bypass while previewing (A/B)
          </label>
          {help && <div className="dialog-help">{def.help}</div>}
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="dialog-buttons">
          <ClassicButton
            disabled={busy}
            type="submit"
          >
            OK
          </ClassicButton>
          <ClassicButton onClick={onClose}>Cancel</ClassicButton>
          <ClassicButton
            disabled={busy}
            title={
              kind === 'insertSilence'
                ? 'Audition the inserted silence at the cursor without committing.'
                : 'Play the pending effect without changing history'
            }
            onClick={() => void submit(true)}
          >
            Preview
          </ClassicButton>
          <ClassicButton onClick={() => setHelp((v) => !v)}>Help</ClassicButton>
        </div>
      </form>
    </ClassicDialog>
  )
}
