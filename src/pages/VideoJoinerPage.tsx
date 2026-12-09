import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { takePendingFiles } from '../app/pendingFiles'
import { addRecent } from '../app/recentProjects'
import { arrayMove } from '@dnd-kit/sortable'
import { Button, Card, FileDropZone, Notice, ProgressBar, formatBytes, formatTime } from '../components/ui'
import { supportsOPFS, supportsFileSystemAccess } from '../lib/platform'
import { engines, selectEngine } from '../features/video/engine'
import { exportErrorMessage } from '../features/video/errors'
import { probeVideo } from '../features/video/engine/webcodecs'
import { outputDimensions } from '../features/video/engine/dimensions'
import { canStreamCopy } from '../features/video/engine/filterGraph'
import { PRESETS, estimateOutputBytes, validateSettings } from '../features/video/presets'
import { chooseDestination, outputName, removeTemp, saveVideoBlob, storageFree } from '../features/video/storage'
import { clipDuration, emptyClip, usableClips, type ClipInfo, type EngineId, type JoinProgress, type JoinSettings } from '../features/video/types'
import { ClipList } from '../features/video/ui/ClipList'
import { OrderPreview } from '../features/video/ui/OrderPreview'
import { OutputSettings } from '../features/video/ui/OutputSettings'

interface ExportResult { blob: Blob; url: string; name: string; duration: number; location: string; elapsed: number }
/** Phones and PCs with ≤4 cores or ≤4 GB RAM start on Small so first exports finish quickly. */
function weakDevice() {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory ?? 8) <= 4
}

export default function VideoJoinerPage() {
  const [clips, setClips] = useState<ClipInfo[]>([])
  const [pending, setPending] = useState(new Set<string>())
  const [settings, setSettings] = useState<JoinSettings>(() => ({ ...(weakDevice() ? PRESETS.small : PRESETS.balanced) }))
  const [forced, setForced] = useState<EngineId | 'auto'>('auto')
  const [selected, setSelected] = useState<EngineId | null>(null)
  const [free, setFree] = useState<number>()
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [progress, setProgress] = useState<JoinProgress>()
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<ExportResult>()
  const controller = useRef<AbortController | null>(null)
  const urls = useRef(new Set<string>())
  const alive = useRef(true)
  const queue = useRef<ClipInfo[]>([])
  const active = useRef(0)
  const ids = useRef(new Set<string>())
  const temp = useRef<string | undefined>(undefined)
  const more = useRef<HTMLInputElement>(null)
  const valid = useMemo(() => usableClips(clips), [clips])
  const duration = valid.reduce((sum, clip) => sum + clipDuration(clip), 0)
  const totalBytes = clips.reduce((sum, clip) => sum + clip.sizeBytes, 0)
  const dimensions = outputDimensions(valid, settings.maxHeight)
  const sourceBytes = valid.reduce((sum, clip) => sum + clip.sizeBytes * clipDuration(clip) / Math.max(clip.durationSec, 1e-6), 0)
  const estimated = estimateOutputBytes(settings, duration, sourceBytes)

  useEffect(() => {
    alive.current = true
    void storageFree().then(setFree)
    return () => {
      alive.current = false; controller.current?.abort(); queue.current = []
      urls.current.forEach(url => URL.revokeObjectURL(url)); urls.current.clear()
      void removeTemp(temp.current)
    }
  }, [])
  useEffect(() => {
    let current = true
    setSelected(null)
    void selectEngine(settings, valid, forced).then(engine => { if (current) setSelected(engine.id) })
      .catch(e => { if (current) setError(e instanceof Error ? e.message : String(e)) })
    return () => { current = false }
  }, [settings, valid, forced])
  const pump = useCallback(function processQueue() {
    while (active.current < 3 && queue.current.length) {
      const entry = queue.current.shift()!
      active.current++
      void probeVideo(entry.file).then(info => {
        if (!alive.current || !ids.current.has(entry.id)) { if (info.thumbnailUrl) URL.revokeObjectURL(info.thumbnailUrl); return }
        if (info.thumbnailUrl) urls.current.add(info.thumbnailUrl)
        setClips(current => current.map(clip => clip.id === entry.id ? { ...info, id: entry.id } : clip))
        setPending(current => { const next = new Set(current); next.delete(entry.id); return next })
      }).finally(() => { active.current--; if (alive.current) processQueue() })
    }
  }, [])
  function addFiles(files: File[]) {
    if (!files.length || busy) return
    void addRecent({ id: 'video-session', kind: 'video', title: `Video join · ${files.length} new clip${files.length === 1 ? '' : 's'}`, updatedAt: Date.now(), route: '/video' }).catch(() => {})
    const entries = files.map(emptyClip)
    entries.forEach(c => ids.current.add(c.id))
    setClips(current => [...current, ...entries])
    setPending(current => new Set([...current, ...entries.map(c => c.id)]))
    queue.current.push(...entries); setError(''); setMessage(''); pump()
  }
  // Files handed over from Home → "Import files" (consumed once).
  useEffect(() => { const handed = takePendingFiles('video'); if (handed.length) addFiles(handed) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  function removeClip(id: string) {
    ids.current.delete(id)
    const clip = clips.find(c => c.id === id)
    if (clip?.thumbnailUrl) { URL.revokeObjectURL(clip.thumbnailUrl); urls.current.delete(clip.thumbnailUrl) }
    queue.current = queue.current.filter(c => c.id !== id)
    setPending(current => { const next = new Set(current); next.delete(id); return next })
    setClips(current => current.filter(c => c.id !== id))
  }
  function discardResult() {
    if (result) { URL.revokeObjectURL(result.url); urls.current.delete(result.url) }
    void removeTemp(temp.current); temp.current = undefined
    setResult(undefined)
  }
  async function merge() {
    if (busy || !selected || !valid.length || pending.size) return
    try { validateSettings(settings) } catch (e) { setError((e as Error).message); return }
    const abort = new AbortController()
    controller.current = abort
    setBusy(true); setError(''); setMessage(''); setProgress(undefined); setElapsed(0); discardResult()
    const started = performance.now()
    const ticker = setInterval(() => { if (alive.current) setElapsed((performance.now() - started) / 1000) }, 500)
    let wake: WakeLockSentinel | undefined
    let reacquire: (() => void) | undefined
    try {
      const name = outputName()
      const destination = await chooseDestination(name)
      abort.signal.throwIfAborted()
      if (destination.kind === 'opfs') temp.current = destination.name
      const available = await storageFree()
      if (alive.current) setFree(available)
      if (destination.kind === 'buffer' && estimated > 300 * 1024 * 1024) {
        setMessage('This browser cannot stream to disk. The estimated output exceeds 300 MB and may run out of memory. Cancel and choose Small if needed.')
      }
      const requestWake = async () => {
        if (!abort.signal.aborted && navigator.wakeLock && document.visibilityState === 'visible') {
          try { wake = await navigator.wakeLock.request('screen') } catch { /* Device policy may deny wake locks. */ }
        }
      }
      await requestWake()
      reacquire = () => { if (!wake || wake.released) void requestWake() }
      document.addEventListener('visibilitychange', reacquire)
      await engines[selected].join(valid, settings, { destination, complete: async value => {
        const blob = value.blob ?? await value.handle!.getFile()
        abort.signal.throwIfAborted()
        const url = URL.createObjectURL(blob)
        urls.current.add(url)
        let location = value.handle ? `Saved to ${value.handle.name}` : 'Ready to save'
        if (!value.handle) {
          const saved = await saveVideoBlob(blob, name)
          location = saved.method === 'cancelled' ? 'Save cancelled · use Save again' : saved.method === 'native'
            ? saved.location ?? 'Documents/SwarStudio' : saved.method === 'download' ? 'Download offered · check your Downloads folder' : 'Saved to your chosen file'
        }
        if (alive.current) setResult({ blob, url, name, duration, location, elapsed: (performance.now() - started) / 1000 })
        // File-backed blob URLs still depend on this OPFS entry. Release it with the result,
        // after preview / Save again have finished, rather than invalidating the file here.
      } }, { signal: abort.signal, onProgress: p => { if (alive.current) setProgress(p) },
        onNotice: m => { if (alive.current) setMessage(m) } })
    } catch (e) {
      if (alive.current) {
        if (abort.signal.aborted || (e as DOMException)?.name === 'AbortError') setMessage('Export cancelled. Your clips are ready to try again.')
        else setError(exportErrorMessage(e))
      }
      await removeTemp(temp.current); temp.current = undefined
    } finally {
      clearInterval(ticker)
      if (reacquire) document.removeEventListener('visibilitychange', reacquire)
      await wake?.release().catch(() => {})
      controller.current = null
      if (alive.current) { setBusy(false); void storageFree().then(setFree) }
    }
  }
  async function saveAgain() {
    if (!result) return
    try {
      const saved = await saveVideoBlob(result.blob, result.name)
      setMessage(saved.method === 'cancelled' ? 'Save cancelled. The preview is still available.' : 'Save requested. Check your selected location or Downloads folder.')
    } catch (e) { setError(`Could not save: ${e instanceof Error ? e.message : String(e)}. Try Save again.`) }
  }
  function startNew() {
    queue.current = []
    ids.current.clear()
    urls.current.forEach(url => URL.revokeObjectURL(url)); urls.current.clear()
    void removeTemp(temp.current); temp.current = undefined
    setClips([]); setPending(new Set()); setResult(undefined); setProgress(undefined); setPreview(false); setError(''); setMessage('')
  }
  return <main className="mx-auto max-w-4xl space-y-5 p-4 pb-20 text-text sm:p-6">
    <div><Link to="/" className="inline-flex min-h-10 items-center text-accent">← Swar Studio</Link>
      <h1 className="text-3xl font-semibold">Video joiner & compressor</h1><p className="mt-2 text-muted">Put your phone clips in order and save one MP4. Processing stays on this device.</p></div>
    <section aria-labelledby="add-title" className="space-y-3"><h2 id="add-title" className="text-xl font-semibold">1. Add your clips</h2>
      <FileDropZone accept="video/*" multiple disabled={busy} onFiles={addFiles} title="Choose videos or drop them here" hint="MP4, MOV, WebM and other readable videos · 10–20 clips work best" />
      <input ref={more} type="file" accept="video/*" multiple hidden onChange={e => { addFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
      {!!clips.length && <Button disabled={busy} onClick={() => more.current?.click()}>Add more</Button>}
    </section>
    {!!clips.length && <section aria-labelledby="order-title" className="space-y-3"><h2 id="order-title" className="text-xl font-semibold">2. Arrange & trim</h2>
      <p aria-live="polite" className="text-sm text-muted">{clips.length} clips · {valid.length} ready · {formatTime(duration)} output · {formatBytes(totalBytes)} input{pending.size > 0 ? ` · Reading ${pending.size}…` : ''}</p>
      {(clips.length > 20 || totalBytes > 1_000_000_000 || duration > 1800) && <Notice tone="warning">Large project. Keep this page open; use Small quality if your phone is short of space or memory. Long mobile exports may take a while.</Notice>}
      <ClipList clips={clips} pending={pending} disabled={busy} onMove={(from, to) => setClips(current => arrayMove(current, from, to))} onRemove={removeClip}
        onTrim={(id, start, end) => setClips(current => current.map(c => c.id === id ? { ...c, trimStartSec: start, trimEndSec: end } : c))} />
    </section>}
    {!!valid.length && <>
      <Card><h2 className="mb-3 text-xl font-semibold">3. Preview order</h2>
        <Button disabled={busy} aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Close preview' : 'Preview order'}</Button>
        {preview && <div className="mt-3"><OrderPreview clips={valid} /></div>}
      </Card>
      <Card><h2 className="mb-4 text-xl font-semibold">4. Output quality</h2>
        <OutputSettings settings={settings} onChange={setSettings} forced={forced} onForce={setForced} selected={selected}
          estimated={estimated} free={free} width={dimensions.width} height={dimensions.height} capped={dimensions.capped} disabled={busy}
          copyable={valid.length > 1 && canStreamCopy(valid, settings.keepAudio)} />
        {!supportsOPFS() && !supportsFileSystemAccess() && estimated > 300 * 1024 * 1024 && <div className="mt-3"><Notice tone="warning">This browser must hold the output in memory. Estimated size exceeds 300 MB; choose Small or use a browser with disk-backed storage.</Notice></div>}
      </Card>
      <Card><h2 className="mb-3 text-xl font-semibold">5. Export one video</h2>
        {!busy && <Button size="lg" variant="primary" disabled={!!pending.size || !selected} onClick={() => { void merge() }}>Merge videos</Button>}
        {busy && <div className="space-y-3" aria-live="polite">
          <p>{progress?.phase === 'finalizing' ? 'Finishing MP4…' : progress?.phase === 'encoding' ? `Encoding clip ${progress.clipIndex + 1} of ${valid.length}` : 'Preparing export…'}</p>
          <ProgressBar value={progress?.fraction ?? 0} label="Overall export" />
          {progress?.phase === 'encoding' && <ProgressBar value={progress.clipFraction ?? 0} label="Current clip" />}
          <p className="text-sm text-muted">Elapsed {formatTime(elapsed)} · ETA {progress?.etaSec === undefined ? 'calculating…' : formatTime(progress.etaSec)} · Keep this page open.</p>
          <Button variant="danger" onClick={() => { controller.current?.abort(); setMessage('Cancelling and cleaning up…') }}>Cancel export</Button>
        </div>}
      </Card>
    </>}
    {error && <Notice tone="error" title="Export needs attention">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {result && <Card><h2 className="mb-2 text-xl font-semibold">Your video is ready</h2>
      <p className="mb-3 text-sm text-muted">{formatBytes(result.blob.size)} · {formatTime(result.duration)} · Exported in {formatTime(result.elapsed)}<br />{result.location}</p>
      <video src={result.url} controls playsInline preload="metadata" className="max-h-96 w-full rounded-xl bg-black" data-testid="result-preview" />
      <div className="mt-3 flex gap-2"><Button onClick={() => { void saveAgain() }}>Save again</Button><Button disabled={busy} onClick={startNew}>Start new</Button></div>
    </Card>}
  </main>
}
