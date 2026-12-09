import { memo, useEffect, useRef } from 'react'
import { Button, Card, Notice, formatTime } from '../../../components/ui'
import type { AnalyzedAudio, RestoredAudio } from '../workerClient'
import { useABPlayer } from './useABPlayer'
function useCanvas(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const canvas = ref.current; if (!canvas) return; const render = () => { const width = canvas.clientWidth, height = canvas.clientHeight, ratio = window.devicePixelRatio || 1; canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); const ctx = canvas.getContext('2d'); if (!ctx) return; ctx.scale(ratio, ratio); draw(ctx, width, height) }; const observer = new ResizeObserver(render); observer.observe(canvas); render(); return () => observer.disconnect() }, [draw])
  return ref
}
function Waveform({ envelope, position, duration, label, onSeek, offset = 0, totalDuration = duration }: { envelope: Float32Array; position: number; duration: number; label: string; onSeek: (p: number) => void; offset?: number; totalDuration?: number }) {
  const canvas = useCanvas((ctx, width, height) => {
    ctx.clearRect(0, 0, width, height); ctx.fillStyle = '#8994a8'; const n = envelope.length / 2
    for (let i = 0; i < n; i++) { const x = i * width / n, y = (1 - envelope[2 * i + 1]) * height / 2, h = Math.max(1, (envelope[2 * i + 1] - envelope[2 * i]) * height / 2); ctx.fillRect(x, y, Math.max(1, width / n), h) }
    ctx.strokeStyle = '#eebf73'; ctx.lineWidth = 2; const playhead = (position + offset) / totalDuration * width; ctx.beginPath(); ctx.moveTo(playhead, 0); ctx.lineTo(playhead, height); ctx.stroke()
  })
  return <div><div className="mb-1 text-sm text-muted">{label}</div><canvas ref={canvas} className="h-24 w-full touch-none rounded-lg bg-surface-2" role="slider" aria-label={`${label} waveform seek`} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Number(position.toFixed(1))} tabIndex={0}
    onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onSeek(position + (e.key === 'ArrowLeft' ? -5 : 5)) } }}
    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); onSeek((e.clientX - r.left) / r.width * totalDuration - offset) }}
    onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { const r = e.currentTarget.getBoundingClientRect(); onSeek((e.clientX - r.left) / r.width * totalDuration - offset) } }} /></div>
}
const Spectrum = memo(function Spectrum({ original, restored }: { original: AnalyzedAudio; restored: RestoredAudio }) {
  const canvas = useCanvas((ctx, width, height) => {
    ctx.clearRect(0, 0, width, height); const min = 30, max = original.audio.sampleRate / 2, log = Math.log(max / min), padding = 30, top = 10, graphH = height - 35
    ctx.font = '11px sans-serif'; ctx.fillStyle = '#9aa5b8'; ctx.strokeStyle = '#344052'
    for (const db of [0, -30, -60, -90]) { const y = top - db / 100 * graphH; ctx.fillText(String(db), 0, y + 3); ctx.beginPath(); ctx.moveTo(padding, y); ctx.lineTo(width, y); ctx.stroke() }
    for (const hz of [100, 1000, 10000]) if (hz < max) { const x = padding + Math.log(hz / min) / log * (width - padding); ctx.fillText(hz >= 1000 ? `${hz / 1000}k` : String(hz), x - 8, height - 4) }
    const plot = (data: Float32Array, n: number, color: string) => { ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); let started = false; for (let k = 1; k < data.length; k++) { const hz = k * original.audio.sampleRate / n; if (hz < min) continue; const x = padding + Math.log(hz / min) / log * (width - padding), db = Math.max(-100, Math.min(0, 10 * Math.log10(Math.max(1e-20, data[k]) / (n * n / 4)))), y = top - db / 100 * graphH; if (!started) { ctx.moveTo(x, y); started = true } else ctx.lineTo(x, y) }; ctx.stroke() }
    plot(original.visuals.spectrum, original.visuals.fftSize, '#8994a8'); plot(restored.visuals.spectrum, restored.visuals.fftSize, '#eebf73'); plot(original.visuals.noise, original.visuals.fftSize, '#69b7ca')
  })
  return <div><canvas ref={canvas} className="h-52 w-full" role="img" aria-label="Average spectrum, decibels versus logarithmic frequency. Original, restored and estimated noise profile." /><p className="text-xs text-muted"><span style={{ color: '#8994a8' }}>Original</span> · <span style={{ color: '#eebf73' }}>Restored</span> · <span style={{ color: '#69b7ca' }}>Estimated noise</span> — dBFS/bin, Hz (log)</p></div>
})
export function Comparison({ original, restored }: { original: AnalyzedAudio; restored: RestoredAudio }) {
  const player = useABPlayer(original, restored)
  return <Card className="space-y-4">
    <h2 className="text-lg font-semibold">Listen & compare</h2>
    <div className="space-y-3">
      <Waveform envelope={original.visuals.envelope} position={player.position} duration={player.duration} totalDuration={original.report.durationSec} offset={restored.trimStartSec} label="Original" onSeek={player.seek} />
      <Waveform envelope={restored.visuals.envelope} position={player.position} duration={player.duration} label="Restored" onSeek={player.seek} />
    </div>
    <details><summary className="min-h-10 cursor-pointer py-2 text-sm">Spectrum comparison</summary><Spectrum original={original} restored={restored} /></details>
    {player.error && <Notice tone="error">{player.error}</Notice>}
    <div className="fixed right-2 bottom-2 left-2 z-10 space-y-3 rounded-xl border border-border bg-bg p-3 shadow-xl lg:sticky lg:right-auto lg:bottom-4 lg:left-auto">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Comparison source">
        <Button size="lg" aria-pressed={player.side === 'original'} variant={player.side === 'original' ? 'primary' : 'secondary'} onClick={() => player.switchSide('original')}>A · Original</Button>
        <Button size="lg" aria-pressed={player.side === 'restored'} variant={player.side === 'restored' ? 'primary' : 'secondary'} onClick={() => player.switchSide('restored')}>B · Restored</Button>
      </div>
      <div className="flex items-center gap-3"><Button onClick={player.toggle} aria-label={player.playing ? 'Pause comparison' : 'Play comparison'}>{player.playing ? 'Pause' : 'Play'}</Button><input type="range" aria-label="Playback position" min={0} max={player.duration} step={0.05} value={player.position} onChange={e => player.seek(Number(e.target.value))} className="h-10 min-w-0 flex-1" /><span className="text-xs tabular-nums text-muted">{formatTime(player.position)} / {formatTime(player.duration)}</span></div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm"><label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={player.matched} onChange={player.toggleMatch} />Match loudness</label><label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={player.loop} onChange={player.toggleLoop} />Loop</label><span className="text-xs text-muted">Keys: A / B / Space</span></div>
    </div>
  </Card>
}
