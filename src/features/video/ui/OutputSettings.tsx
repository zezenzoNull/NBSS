import { Button, Notice, formatBytes } from '../../../components/ui'
import { PRESETS } from '../presets'
import type { EngineId, JoinSettings } from '../types'

export function OutputSettings({ settings, onChange, forced, onForce, selected, estimated, free, width, height, capped, disabled, copyable = false }: {
  settings: JoinSettings; onChange: (s: JoinSettings) => void; forced: EngineId | 'auto'; onForce: (s: EngineId | 'auto') => void
  selected: EngineId | null; estimated: number; free?: number; width: number; height: number; capped: boolean; disabled: boolean
  /** All clips share one camera format, so 'Original' can join them without re-compressing. */
  copyable?: boolean
}) {
  const numeric = (label: string, key: 'maxHeight' | 'videoBitrate' | 'audioBitrate', min: number, max: number, factor = 1, step = 1) =>
    <label className="text-sm">{label}<input type="number" min={min} max={max} step={step} disabled={disabled} value={settings[key] / factor}
      onChange={e => onChange({ ...settings, [key]: Number(e.target.value) * factor })} className="mt-1 block h-11 w-full rounded-lg border border-border bg-surface-2 px-3" /></label>
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">{(['original', 'small', 'balanced', 'high', 'custom'] as const).map(preset => <Button key={preset} aria-pressed={settings.preset === preset}
      disabled={disabled} variant={settings.preset === preset ? 'primary' : 'secondary'} onClick={() => onChange(preset === 'custom'
        ? { ...settings, preset } : { ...PRESETS[preset], keepAudio: settings.keepAudio, fit: settings.fit })}>{preset === 'original' ? 'Original · fastest' : preset[0].toUpperCase() + preset.slice(1)}</Button>)}</div>
    {copyable && settings.preset !== 'original' && <Notice title="These clips can be joined almost instantly">
      They all come from the same camera with the same settings. <strong>Original · fastest</strong> joins them in seconds, even on a slow phone, at the camera’s full quality (bigger file).
      <div className="mt-2"><Button disabled={disabled} onClick={() => onChange({ ...PRESETS.original, keepAudio: settings.keepAudio, fit: settings.fit })}>Use Original · fastest</Button></div>
    </Notice>}
    <p className="text-sm text-muted" data-testid="video-preset-help">{{
      original: 'Original · fastest: joins the clips without re-compressing them, so it finishes in seconds even on slow phones and keeps the camera’s full quality. The file is as big as the clips added together. Works when all clips come from the same camera with the same settings; otherwise it automatically uses Balanced. Trimmed edges may shift by up to about 2 seconds.',
      small: 'Small: 480p, smallest file. Good for WhatsApp and phones with little storage. Picture is softer on a big TV.',
      balanced: 'Balanced (recommended): 720p HD. Clear picture on phones and laptops at a sensible file size.',
      high: 'High: 1080p Full HD. Sharpest picture, but the file is about twice as big and takes longer to make.',
      custom: 'Custom: choose the size and quality yourself. Higher numbers = sharper picture and bigger file.',
    }[settings.preset]}</p>
    {settings.preset === 'custom' && <div className="grid grid-cols-2 gap-3">
      {numeric('Short side (pixels)', 'maxHeight', 360, 1080)}{numeric('Video (Mbps)', 'videoBitrate', 0.5, 12, 1_000_000, 0.1)}
      <label className="text-sm">Frame rate<select className="mt-1 block h-11 w-full rounded-lg border border-border bg-surface-2 px-3" disabled={disabled} value={settings.fps} onChange={e => onChange({ ...settings, fps: Number(e.target.value) })}>
        {[24, 25, 30, 60].map(fps => <option key={fps} value={fps}>{fps} fps</option>)}</select></label>
      {numeric('Audio (kbps)', 'audioBitrate', 64, 256, 1000)}
    </div>}
    <div className="flex flex-wrap gap-4">
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={settings.keepAudio} disabled={disabled} onChange={e => onChange({ ...settings, keepAudio: e.target.checked })} className="size-5" />Keep audio</label>
      <label className="flex min-h-10 items-center gap-2">Fit<select disabled={disabled} value={settings.fit} onChange={e => onChange({ ...settings, fit: e.target.value as JoinSettings['fit'] })} className="h-11 rounded-lg border border-border bg-surface-2 px-3">
        <option value="contain">Contain · black bars</option><option value="cover">Cover · crop edges</option></select></label>
    </div>
    <ul className="space-y-1 text-xs text-muted">
      <li><strong>Keep audio:</strong> untick to make a silent video (for example, to add music later).</li>
      <li><strong>Fit:</strong> when clips have different shapes (phone upright vs. sideways), “Contain” shows the whole picture with black bars; “Cover” fills the screen but cuts off the edges.</li>
      {settings.preset === 'custom' && <li><strong>Short side</strong> is the video size (720 = HD, 1080 = Full HD). <strong>Video Mbps</strong> is picture quality (2–5 is typical). <strong>Frame rate</strong>: 30 is normal, 60 is smoother but bigger. <strong>Audio kbps</strong>: 128 is good, 192+ for music.</li>}
    </ul>
    <p className="text-sm">{settings.preset === 'original' ? <>MP4 · camera’s original video, not re-compressed{settings.keepAudio ? ' + AAC stereo' : ' · silent'}</> : <>MP4 · H.264{settings.keepAudio ? ' + AAC stereo' : ' · silent'} · {width}×{height} · {settings.fps} fps</>}<br />
      Estimated output: <strong>{formatBytes(estimated)}</strong> · Free browser storage: {free === undefined ? 'unavailable' : formatBytes(free)}</p>
    {capped && settings.preset !== 'original' && <Notice>Resolution capped to the largest source short side to avoid upscaling the output.</Notice>}
    {free !== undefined && free < estimated * 1.3 && <Notice tone="warning">Low browser storage: keep at least {formatBytes(estimated * 1.3)} free. Free space or choose Small before exporting.</Notice>}
    <details><summary className="min-h-10 cursor-pointer text-muted">Advanced · export engine</summary>
      <p className="mb-2 text-xs text-muted">Leave this on <strong>Auto</strong>. WebCodecs is the fast engine that uses your device’s video hardware. FFmpeg is a slow backup that works in almost every browser — use it only if the fast one fails.</p>
      <label className="flex flex-wrap items-center gap-2">Engine<select aria-label="Export engine" disabled={disabled} value={forced} onChange={e => onForce(e.target.value as EngineId | 'auto')} className="h-11 rounded-lg border border-border bg-surface-2 px-3">
        <option value="auto">Auto</option><option value="webcodecs">WebCodecs</option><option value="ffmpeg">FFmpeg fallback</option><option value="native" disabled>Native Android · coming later</option></select></label>
    </details>
    <p className="text-sm text-muted">Selected engine: <strong data-testid="selected-engine">{selected ?? 'checking…'}</strong>{selected === 'webcodecs' && ' · hardware encoding when available; streams to disk.'}</p>
    {selected === 'ffmpeg' && <Notice tone="warning" title="FFmpeg fallback: slow and memory limited">Exports may take several times the video duration. Output must fit in memory (about 2 GB wasm limit). Choose Small and keep total input below about 1 GB.</Notice>}
  </div>
}
