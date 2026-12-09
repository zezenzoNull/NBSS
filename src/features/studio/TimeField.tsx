import { useEffect, useRef, useState } from 'react'
import { timeLabel } from './Scopes'

export function parseTime(text: string): number | undefined {
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(text.trim())) return
  const parts = text.trim().split(':').map(Number)
  if (parts.slice(1).some((p) => p >= 60)) return
  const seconds = parts.reduce((sum, p) => sum * 60 + p, 0)
  return Number.isFinite(seconds) ? seconds : undefined
}

export default function TimeField({ label, samples, rate, onCommit }: {
  label: string; samples: number; rate: number; onCommit: (samples: number) => string | void
}) {
  const [draft, setDraft] = useState(timeLabel(samples / rate))
  const [error, setError] = useState('')
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setDraft(timeLabel(samples / rate)) }, [samples, rate])
  const commit = () => {
    const seconds = parseTime(draft)
    const message = seconds === undefined ? 'Enter hours:minutes:seconds or seconds.' : onCommit(Math.round(seconds * rate))
    setError(message ?? '')
    if (seconds !== undefined && !message) setDraft(timeLabel(seconds))
  }
  const name = label.replace('Selection ', '')
  return <label>{name[0].toUpperCase() + name.slice(1)}{' '}
    <input className="sel-field" aria-label={label} type="text" inputMode="decimal"
      aria-invalid={!!error} title={error || 'hh:mm:ss.sss (or seconds)'} value={draft}
      onFocus={() => { focused.current = true }}
      onChange={(e) => { setDraft(e.target.value); setError('') }}
      onBlur={() => { focused.current = false; commit() }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit() }
        if (e.key === 'Escape') { setDraft(timeLabel(samples / rate)); setError(''); e.stopPropagation() }
      }} />
    {error && <span role="alert">{error}</span>}
  </label>
}
