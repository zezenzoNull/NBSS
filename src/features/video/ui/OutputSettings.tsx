import { Button, Notice, formatBytes } from '../../../components/ui'
import { PRESETS } from '../presets'
import type { EngineId, JoinSettings } from '../types'

export function OutputSettings({ settings, onChange, forced, onForce, selected, estimated, free, width, height, capped, disabled }: {
  settings: JoinSettings; onChange: (s: JoinSettings) => void; forced: EngineId | 'auto'; onForce: (s: EngineId | 'auto') => void
  selected: EngineId | null; estimated: number; free?: number; width: number; height: number; capped: boolean; disabled: boolean
}) {
  const numeric = (label: string, key: 'maxHeight' | 'videoBitrate' | 'audioBitrate', min: number, max: number, factor = 1, step = 1) =>
    <label className="text-sm">{label}<input type="number" min={min} max={max} step={step} disabled={disabled} value={settings[key] / factor}
      onChange={e => onChange({ ...settings, [key]: Number(e.target.value) * factor })} className="mt-1 block h-11 w-full rounded-lg border border-border bg-surface-2 px-3" /></label>
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">{(['small', 'balanced', 'high', 'custom'] as const).map(preset => <Button key={preset} aria-pressed={settings.preset === preset}
      disabled={disabled} variant={settings.preset === preset ? 'primary' : 'secondary'} onClick={() => onChange(preset === 'custom'
        ? { ...settings, preset } : { ...PRESETS[preset], keepAudio: settings.keepAudio, fit: settings.fit })}>{preset[0].toUpperCase() + preset.slice(1)}</Button>)}</div>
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
    <p className="text-sm">MP4 · H.264{settings.keepAudio ? ' + AAC stereo' : ' · silent'} · {width}×{height} · {settings.fps} fps<br />
      Estimated output: <strong>{formatBytes(estimated)}</strong> · Free browser storage: {free === undefined ? 'unavailable' : formatBytes(free)}</p>
    {capped && <Notice>Resolution capped to the largest source short side to avoid upscaling the output.</Notice>}
    {free !== undefined && free < estimated * 1.3 && <Notice tone="warning">Low browser storage: keep at least {formatBytes(estimated * 1.3)} free. Free space or choose Small before exporting.</Notice>}
    <details><summary className="min-h-10 cursor-pointer text-muted">Advanced · export engine</summary>
      <label className="flex flex-wrap items-center gap-2">Engine<select aria-label="Export engine" disabled={disabled} value={forced} onChange={e => onForce(e.target.value as EngineId | 'auto')} className="h-11 rounded-lg border border-border bg-surface-2 px-3">
        <option value="auto">Auto</option><option value="webcodecs">WebCodecs</option><option value="ffmpeg">FFmpeg fallback</option><option value="native" disabled>Native Android · coming later</option></select></label>
    </details>
    <p className="text-sm text-muted">Selected engine: <strong data-testid="selected-engine">{selected ?? 'checking…'}</strong>{selected === 'webcodecs' && ' · hardware encoding when available; streams to disk.'}</p>
    {selected === 'ffmpeg' && <Notice tone="warning" title="FFmpeg fallback: slow and memory limited">Exports may take several times the video duration. Output must fit in memory (about 2 GB wasm limit). Choose Small and keep total input below about 1 GB.</Notice>}
  </div>
}
