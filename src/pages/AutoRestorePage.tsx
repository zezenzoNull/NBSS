import { useEffect, useMemo, useRef, useState } from 'react'
import { takePendingFiles } from '../app/pendingFiles'
import { addRecent } from '../app/recentProjects'
import { Badge, Button, Card, FileDropZone, Notice, ProgressBar, Slider, formatTime } from '../components/ui'
import { buildSettings } from '../features/audio/dsp'
import type { Preset, RestorationSettings } from '../features/audio/dsp'
import { decodeAudio } from '../features/audio/io/decode'
import { AudioWorkerClient } from '../features/audio/workerClient'
import type { AnalyzedAudio, RestoredAudio } from '../features/audio/workerClient'
import { Comparison } from '../features/audio/ui/Comparison'
import { ExportPanel } from '../features/audio/ui/ExportPanel'
import repairLicense from '../features/audio/LICENSE-audio-restore.txt?raw'

type Module = Exclude<keyof RestorationSettings, 'preset' | 'intensity'>
// Plain-language help shown under every option (written for non-technical users).
const modules: { key: Module; title: string; help: string }[] = [
  { key: 'dc', title: 'Electrical offset removal', help: 'Fixes an invisible electrical shift in old transfers that can cause a thump at the start or end. You will not hear a difference; it just makes the file healthier.' },
  { key: 'hum', title: 'Mains hum notches', help: 'Removes the low, steady "hmmm" buzz from electrical wiring (50 Hz in India). Only the hum is taken out; the music around it is left alone.' },
  { key: 'declick', title: 'Isolated click repair', help: 'Finds the small ticks, clicks and crackle from old records and smoothly fills them in, like retouching dust spots on a photo.' },
  { key: 'declip', title: 'Clipped peak repair', help: 'Where the loudest notes were recorded too loud and got "flattened" (harsh, crunchy sound), this rebuilds the missing tops of the sound waves.' },
  { key: 'denoise', title: 'Conservative hiss reduction', help: 'Lowers the steady "shhhh" tape/record hiss behind the music. It is kept gentle on purpose: too much makes voices sound watery or robotic.' },
  { key: 'eq', title: 'Gentle tone shaping', help: 'Removes deep rumble and hiss above the music, and adds a touch of warmth and voice clarity. Very small changes, so the old character stays.' },
  { key: 'dynamics', title: 'Gentle dynamics control', help: 'Brings very loud and very soft parts slightly closer together so the song is easier to listen to. Off for Gentle to keep the original feeling.' },
  { key: 'loudness', title: 'Loudness normalisation', help: 'Sets the overall volume to a comfortable, modern listening level without ever letting it distort.' },
  { key: 'stereo', title: 'Mono / channel balance preservation', help: 'Old songs were often recorded in mono (one channel). This keeps mono songs mono and fixes one side being louder than the other.' },
  { key: 'trimSilence', title: 'Trim surrounding silence', help: 'Cuts long empty silence or noise before the song starts and after it ends, with a soft fade so it does not click.' },
  { key: 'bandwidthExtension', title: 'Synthetic bandwidth extension (optional)', help: 'Adds made-up "air" and brightness above what the old recording contains. It is NOT original sound, can sound artificial, and is off by default.' },
]
const presetHelp: Record<Preset, string> = {
  gentle: 'Gentle: the lightest touch. Removes only the most distracting noise and keeps the recording almost exactly as it was. Best for recordings that are already fairly clean.',
  balanced: 'Balanced (recommended): clearer sound with noticeably less hiss, hum and clicks, while keeping the natural voice and instruments. Start here.',
  strong: 'Strong: for badly damaged recordings. Removes much more noise, but listen carefully — voices can start to sound thin or watery.',
}
type Progress = { stage: string; fraction: number; phase: 'decode' | 'analyze' | 'restore' }
const issueLabels = { hiss: 'Hiss', hum: 'Hum', clicks: 'Clicks', clipping: 'Clipped peaks', dc: 'Offset', imbalance: 'Balance', lowLevel: 'Quiet', bandLimited: 'Limited bandwidth', pseudoStereo: 'Mono', silencePadding: 'Silence' }
export default function AutoRestorePage() {
  const worker = useRef(new AudioWorkerClient()), abort = useRef<AbortController | null>(null), generation = useRef(0), workerLoaded = useRef(false), running = useRef(false), pending = useRef<{ settings: RestorationSettings; generation: number } | null>(null)
  const [original, setOriginal] = useState<AnalyzedAudio | null>(null), [restored, setRestored] = useState<RestoredAudio | null>(null), [name, setName] = useState('recording'), [preset, setPreset] = useState<Preset>('balanced'), [intensity, setIntensity] = useState(65), [overrides, setOverrides] = useState<Partial<Record<Module, boolean>>>({}), [targetLufs, setTargetLufs] = useState(-16)
  const [progress, setProgress] = useState<Progress | null>(null), [error, setError] = useState(''), [warnings, setWarnings] = useState<string[]>([]), [cancelled, setCancelled] = useState(false), [retry, setRetry] = useState(0), [applied, setApplied] = useState<RestorationSettings | null>(null)
  const settings = useMemo(() => {
    if (!original) return null
    const s = buildSettings(preset, original.report, intensity / 100)
    for (const { key } of modules) if (overrides[key] !== undefined) s[key].enabled = overrides[key]!
    s.loudness.targetLufs = targetLufs
    return s
  }, [original, preset, intensity, overrides, targetLufs])
  // Files handed over from Home → "Import files" (consumed once).
  useEffect(() => { const [handed] = takePendingFiles('auto'); if (handed) void importFile(handed) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { generation.current++; abort.current?.abort(); worker.current.dispose() }, [])
  const importFile = async (file: File) => {
    void addRecent({ id: `auto-${file.name}-${file.size}`, kind: 'auto', title: file.name, updatedAt: Date.now(), route: '/audio/auto' }).catch(() => {})
    const id = ++generation.current; worker.current.cancel(); abort.current?.abort(); const controller = new AbortController(); abort.current = controller; pending.current = null; workerLoaded.current = false
    setOriginal(null); setRestored(null); setApplied(null); setError(''); setWarnings([]); setName(file.name); setPreset('balanced'); setIntensity(65); setOverrides({}); setCancelled(false); setProgress({ stage: 'Opening recording', fraction: 0, phase: 'decode' })
    try {
      const decoded = await decodeAudio(file, { signal: controller.signal, onWarning: message => { if (id === generation.current) setWarnings([message]) }, onProgress: fraction => { if (id === generation.current) setProgress({ stage: 'Decoding at original sample rate', fraction, phase: 'decode' }) } })
      if (id !== generation.current) return
      setWarnings(decoded.warnings); setProgress({ stage: 'Analysing recording', fraction: 0, phase: 'analyze' })
      const analyzed = await worker.current.analyze(decoded.audio, p => { if (id === generation.current) setProgress({ ...p, phase: 'analyze' }) })
      if (id !== generation.current) return
      workerLoaded.current = true; setOriginal(analyzed); setProgress(null)
    } catch (e) { if (id === generation.current) { if ((e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : 'Unable to open this recording.'); setProgress(null) } }
  }
  useEffect(() => {
    if (!settings || !original) return
    const id = generation.current
    const drain = async () => {
      if (running.current) return
      running.current = true
      try {
        while (pending.current) {
          const job = pending.current; pending.current = null
          if (job.generation !== generation.current) continue
          setCancelled(false); setError(''); setProgress({ stage: 'Preparing restoration', fraction: 0, phase: 'restore' })
          if (!workerLoaded.current) {
            // A terminated worker has no cached source. Playback buffers remain owned by the UI.
            await worker.current.analyze({ sampleRate: original.audio.sampleRate, channels: original.audio.channels.map(c => c.slice()) })
            if (job.generation !== generation.current) continue
            workerLoaded.current = true
          }
          const result = await worker.current.restore(job.settings, p => { if (job.generation === generation.current) setProgress({ ...p, phase: 'restore' }) })
          if (job.generation === generation.current) { setRestored(result); setApplied(job.settings) }
        }
      } catch (e) { workerLoaded.current = false; if (id === generation.current && (e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : 'Restoration failed.') }
      finally { running.current = false; if (id === generation.current) setProgress(null); if (pending.current) void drain() }
    }
    const timer = setTimeout(() => { pending.current = { settings, generation: id }; void drain() }, 400)
    return () => clearTimeout(timer)
  }, [settings, original, retry])
  const cancel = () => { generation.current++; pending.current = null; abort.current?.abort(); worker.current.cancel(); workerLoaded.current = false; setProgress(null); setCancelled(true) }
  const restoring = progress?.phase === 'restore', loading = progress?.phase === 'decode' || progress?.phase === 'analyze'
  const report = original?.report
  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 pb-64 sm:px-6 lg:pb-24 [&_input[type=range]]:min-h-10">
    <header className="space-y-2"><Badge tone="accent">On-device audio restoration</Badge><h1 className="text-3xl font-semibold tracking-tight">Let the song breathe again.</h1><p className="max-w-2xl text-muted">Reduce hiss, hum and isolated clicks with a light touch. Preserve the voice, warmth and rhythm of the recording.</p></header>
    <FileDropZone accept="audio/*,.flac,.m4a,.aac,.wav,.mp3,.ogg,.opus" title={original ? 'Import another recording' : 'Import an old song'} hint="WAV, MP3, FLAC, M4A, AAC or OGG · processed locally" disabled={!!loading} onFiles={files => { if (files[0]) void importFile(files[0]) }} />
    {progress && <Card className="space-y-3"><ProgressBar value={progress.fraction} label={progress.phase === 'analyze' ? 'Analysing…' : progress.stage} /><p className="text-sm text-muted">{progress.phase === 'analyze' ? 'Measuring noise, peaks, clicks and loudness. Progress advances when each operation completes.' : restoring && restored ? 'The previous result remains available while these settings are processed.' : 'All processing stays on this device.'}</p><Button onClick={cancel}>Cancel {progress.phase === 'restore' ? 'restoration' : 'import'}</Button></Card>}
    {error && <Notice tone="error">{error}</Notice>}
    {warnings.map((w, i) => <Notice key={i} tone="warning">{w}</Notice>)}
    {cancelled && <Notice>Processing cancelled.{original && <Button className="ml-3" onClick={() => { setCancelled(false); setRetry(n => n + 1) }}>Apply latest settings</Button>}</Notice>}
    {report && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className="space-y-5"><Card className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="break-all text-lg font-semibold">{name}</h2><Badge>{report.isEffectivelyMono ? 'Mono recording' : 'Stereo'}</Badge></div>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">{[
          ['Duration', formatTime(report.durationSec)], ['Native sample rate', `${report.sampleRate.toLocaleString()} Hz`],
          ['Loudness', Number.isFinite(report.integratedLufs) ? `${report.integratedLufs.toFixed(1)} LUFS` : 'Below gate'], ['Bandwidth', report.bandwidthHz ? `${(report.bandwidthHz / 1000).toFixed(1)} kHz` : 'No tonal content'],
        ].map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}</dl>
        <ul className="space-y-2">{report.issues.map((issue, i) => <li key={i} className="flex items-start gap-2 text-sm"><Badge tone={issue.severity === 3 ? 'warning' : 'muted'}>{issueLabels[issue.kind]}</Badge><span className="text-muted">{issue.detail}</span></li>)}</ul>
        {!report.issues.length && <p className="text-sm text-muted">No clear damage detected. Gentle settings are a good starting point.</p>}
      </Card>{original && restored && <div data-applied-preset={applied?.preset}><Comparison original={original} restored={restored} /></div>}
      {restored && restored.warnings.length > 0 && <Notice tone="warning" title="Listen before exporting"><ul className="list-inside list-disc space-y-1">{restored.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></Notice>}
      </div>
      <div className="space-y-5"><Card className="space-y-5"><h2 className="text-lg font-semibold">Restoration character</h2><div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1" role="group" aria-label="Restoration preset">{(['gentle', 'balanced', 'strong'] as const).map(p => <Button key={p} aria-pressed={preset === p} variant={preset === p ? 'primary' : 'ghost'} onClick={() => { setPreset(p); setOverrides({}) }}>{p[0].toUpperCase() + p.slice(1)}</Button>)}</div>
        <p className="text-sm text-muted" data-testid="preset-help">{presetHelp[preset]}</p>
        <Slider label="Intensity" min={0} max={100} value={intensity} onChange={setIntensity} format={v => `${v}%`} />
        <p className="text-xs text-muted">How strongly the chosen style is applied. Lower = closer to the original, higher = more cleaning. If voices start to sound "underwater" or metallic, turn it down. Changes are heard after a short pause.</p>
        <p className="text-xs text-muted">Tip: use the <strong>Original / Restored</strong> buttons above (or keys A and B) to switch while the song plays. Both are played at the same volume so you judge the cleaning, not the loudness. On a recording that was already restored you may hear very little difference — that is normal.</p>
        <details><summary className="min-h-10 cursor-pointer py-2">What was applied / individual repairs (tick or untick each one)</summary><div className="mt-2 space-y-2">{settings && modules.map(({ key, title, help }) => <div key={key}><label className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" checked={settings[key].enabled} onChange={e => setOverrides(s => ({ ...s, [key]: e.target.checked }))} />{title}</label><p className="ml-7 text-xs text-muted">{help}</p>{applied && restored?.log.find(l => l.module === key) && <p className="ml-6 text-xs text-muted">{restored.log.find(l => l.module === key)!.note}</p>}</div>)}
          <Slider label="Target loudness" min={-24} max={-12} value={targetLufs} onChange={setTargetLufs} format={v => `${v} LUFS`} />
          <p className="text-xs text-muted">How loud the finished song is. −16 is a comfortable level like most music apps; −14 is louder, −20 quieter. A safety limiter always prevents distortion, so very dynamic songs may end up a little quieter than the target.</p>
          <Notice tone="warning">Synthetic — adds new high-frequency content that was not in the original recording. Bandwidth extension is off by default.</Notice>
        </div></details>
      </Card>{restored && <ExportPanel key={name} audio={restored.audio} name={name} mono={report.isEffectivelyMono} />}</div>
    </div>}
    <p className="max-w-3xl text-xs text-muted">Restoration aims to reduce damage, not to recreate the original performance. Only process recordings you have the right to use.</p>
    <details className="max-w-3xl text-xs text-muted"><summary className="min-h-10 cursor-pointer py-2">Audio repair attribution</summary><pre className="whitespace-pre-wrap">{repairLicense}</pre></details>
  </main>
}
