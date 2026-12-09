// Shared UI primitives. Keep these small and dependency-free so every feature
// (video, auto-restore, studio) renders consistently. Extend, don't fork.
import { useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:brightness-110',
  secondary: 'bg-surface-2 text-text border border-border hover:border-accent',
  ghost: 'text-text hover:bg-surface-2',
  danger: 'bg-danger text-white hover:brightness-110',
}

export function Button({ variant = 'secondary', size = 'md', className, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4', lg: 'h-12 px-6 text-lg' }
  return (
    <button
      type="button"
      {...rest}
      className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium transition',
        'disabled:opacity-40 disabled:pointer-events-none min-w-10', variants[variant], sizes[size], className)}
    />
  )
}

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={cx('rounded-2xl border border-border bg-surface p-4 sm:p-6', className)}>{children}</div>
}

export function Slider({ label, value, min, max, step = 1, onChange, format, disabled }: {
  label: string; value: number; min: number; max: number; step?: number
  onChange: (v: number) => void; format?: (v: number) => string; disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-sm">
        <label htmlFor={id} className="text-muted">{label}</label>
        <span className="font-mono tabular-nums">{format ? format(value) : value}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={e => onChange(Number(e.target.value))} className="h-6 w-full" />
    </div>
  )
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div className="flex flex-col gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={label}>
      {label && <div className="flex justify-between text-sm text-muted"><span>{label}</span><span className="tabular-nums">{pct.toFixed(0)}%</span></div>}
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Badge({ tone = 'muted', children }: { tone?: 'muted' | 'success' | 'warning' | 'danger' | 'accent'; children: ReactNode }) {
  const tones = {
    muted: 'bg-surface-2 text-muted', success: 'bg-success/15 text-success', warning: 'bg-warning/15 text-warning',
    danger: 'bg-danger/15 text-danger', accent: 'bg-accent/15 text-accent',
  }
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'error' | 'success'; title?: string; children: ReactNode }) {
  const tones = {
    info: 'border-accent-2/40 bg-accent-2/10', warning: 'border-warning/40 bg-warning/10',
    error: 'border-danger/40 bg-danger/10', success: 'border-success/40 bg-success/10',
  }
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('rounded-xl border p-3 text-sm', tones[tone])}>
      {title && <div className="mb-1 font-semibold">{title}</div>}
      {children}
    </div>
  )
}

/** Drag-and-drop + click-to-pick file zone. Works with phone gallery pickers via `accept`. */
export function FileDropZone({ accept, multiple, onFiles, title, hint, disabled }: {
  accept: string; multiple?: boolean; onFiles: (files: File[]) => void; title: string; hint?: string; disabled?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      role="button" tabIndex={0} aria-disabled={disabled}
      onClick={() => !disabled && input.current?.click()}
      onKeyDown={e => { if (!disabled && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); input.current?.click() } }}
      onDragOver={e => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); if (!disabled) onFiles([...e.dataTransfer.files]) }}
      className={cx('flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition',
        over ? 'border-accent bg-accent/5' : 'border-border hover:border-accent', disabled && 'opacity-40')}
    >
      <div className="text-lg font-semibold">{title}</div>
      {hint && <div className="text-sm text-muted">{hint}</div>}
      <input ref={input} type="file" accept={accept} multiple={multiple} hidden
        onChange={e => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
    </div>
  )
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—'
  const u = ['B', 'KB', 'MB', 'GB']
  let i = 0
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++ }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec)) return '—'
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${r.toFixed(0).padStart(2, '0')}` : `${m}:${r.toFixed(1).padStart(4, '0')}`
}

export { cx }
