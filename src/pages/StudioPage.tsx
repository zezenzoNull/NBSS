import { pcmBytes, PCM_WARNING_BYTES } from '../features/audio/dsp/channels'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { AudioData } from '../features/audio/dsp/types'
import { decodeAudio } from '../features/audio/io/decode'
import { addRecent, removeRecent } from '../app/recentProjects'
import { takePendingFiles } from '../app/pendingFiles'
import { formatBytes, ProgressBar, cx } from '../components/ui'
import { saveBlob } from '../lib/saveFile'
import { StudioClient } from '../features/studio/client'
import { StudioPlayback } from '../features/studio/playback'
import {
  addOp,
  opName,
  parseProject,
  serializeProject,
  type EditOp,
  type Project,
  type SampleRange,
  type SourceRef,
} from '../features/studio/project'
import { deleteProject, listProjects, readProject, saveProject } from '../features/studio/storage'
import type { RenderResult } from '../features/studio/protocol'
import ClassicDialog, { ClassicButton } from '../features/studio/ClassicDialog'
import EffectDialog, { type EffectKind } from '../features/studio/EffectDialog'
import Regions from '../features/studio/Regions'
import { moveAnnotations } from '../features/studio/annotations'
import Measurements from '../features/studio/Measurements'
import ExportDialog from '../features/studio/ExportDialog'
import ChannelConverter from '../features/studio/ChannelConverter'
import BatchDialog from '../features/studio/BatchDialog'
import WaveEditor, {
  zoomView,
  type SpectralSettings,
  type SpectralSelection,
} from '../features/studio/WaveEditor'
import Scopes, { timeLabel } from '../features/studio/Scopes'
import Icon, { type IconName } from '../features/studio/Icon'
import '../features/studio/classic.css'
import { version } from '../../package.json'

type UtilityDialog =
  | 'deleteProject'
  | 'projects'
  | 'properties'
  | 'help'
  | 'about'
  | 'goto'
  | 'new'
  | 'rename'
  | 'preferences'
  | 'export'
  | 'batch'
type MenuItem = {
  label: string
  key?: string
  action: () => void
  disabled?: boolean
  hint?: string
  checked?: boolean
  submenu?: MenuItem[]
} | null
const shortcuts =
  'M Marker · Ctrl+Shift+P Properties · Shift+Home/End Extend · Ctrl+N New · Ctrl+O Open · Ctrl+S Save · Ctrl+Z Undo · Ctrl+Shift+Z / Ctrl+Y Redo · Ctrl+X/C/V Cut/Copy/Paste · Delete Clear · Ctrl+T Crop · Ctrl+A Select All · Space Play/Stop · Home/End Seek · ↑/↓ Zoom · Ctrl+L Loop · F1 Help.'

export default function StudioPage() {
  const navigate = useNavigate(),
    location = useLocation()
  const client = useRef(new StudioClient()).current,
    playback = useRef(new StudioPlayback()).current
  const channelInput = useRef<HTMLInputElement>(null)
  const [converter, setConverter] = useState(false)
  const input = useRef<HTMLInputElement>(null),
    projectInput = useRef<HTMLInputElement>(null)
  const [project, setProject] = useState<Project>(),
    [render, setRender] = useState<RenderResult>(),
    [projects, setProjects] = useState<Project[]>([])
  const [regionsVisible, setRegionsVisible] = useState(false)
  const [proTools, setProTools] = useState(true)
  const [measurement, setMeasurement] = useState<'loudness' | 'statistics'>()
  const [arrangement, setArrangement] = useState<'tile' | 'cascade'>('tile')
  const [clipboard, setClipboard] = useState<SourceRef>(),
    [menu, setMenu] = useState<string>(),
    [utility, setUtility] = useState<UtilityDialog>()
  const [effect, setEffect] = useState<EffectKind>(),
    [effectPreset, setEffectPreset] = useState(0),
    [hint, setHint] = useState('Ready'),
    [error, setError] = useState('')
  const [busy, setBusy] = useState<{ stage: string; fraction: number }>(),
    [loop, setLoop] = useState(false),
    [playing, setPlaying] = useState(false)
  const [tool, setTool] = useState<'select' | 'zoom'>('select'),
    [history, setHistory] = useState(true),
    [follow, setFollow] = useState(true)
  const [meters, setMeters] = useState(true),
    [spectrumVisible, setSpectrumVisible] = useState(true),
    [timeVisible, setTimeVisible] = useState(true),
    [status, setStatus] = useState(true)
  const [spectralSettings, setSpectralSettings] = useState<SpectralSettings>({
    size: 2048,
    rangeDb: 90,
    log: true,
  })
  const [spectral, setSpectral] = useState<SpectralSelection>({ lowHz: 0, highHz: 22050 }),
    [selectionSpectrum, setSelectionSpectrum] = useState<Float32Array>()
  const [context, setContext] = useState<{ x: number; y: number }>(),
    [storage, setStorage] = useState(''),
    [value, setValue] = useState('')
  const latest = useRef(project)
  latest.current = project
  const active = useRef(false),
    abort = useRef<AbortController | undefined>(undefined),
    hydrated = useRef(false),
    mounted = useRef(true)
  const paused = useRef(false)
  const playMode = useRef<'all' | 'selection' | 'cursor'>('cursor')
  const playOrigin = useRef(0)
  const length = render?.audio.channels[0].length ?? 0,
    rate = render?.audio.sampleRate ?? 44100
  const selected = !!project && project.selection.end > project.selection.start
  const range = project && selected ? project.selection : { start: 0, end: length }
  const progress = (fraction: number, stage: string) => {
    if (mounted.current) setBusy({ fraction, stage })
  }

  async function run(action: (signal: AbortSignal) => Promise<void>, stage: string) {
    if (active.current) return
    active.current = true
    abort.current = new AbortController()
    setError('')
    setBusy({ fraction: 0, stage })
    playback.pause()
    try {
      await action(abort.current.signal)
    } catch (e) {
      hydrated.current = false
      if (mounted.current) {
        if (e instanceof Error && e.name === 'AbortError')
          setHint('Cancelled. Previous edit retained.')
        else setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      active.current = false
      if (mounted.current) setBusy(undefined)
    }
  }
  const recent = (p: Project) =>
    addRecent({
      id: p.id,
      kind: 'studio',
      title: p.name,
      updatedAt: p.updatedAt,
      route: `/audio/studio?project=${encodeURIComponent(p.id)}`,
    }).catch(() => {})
  async function persist(p: Project) {
    await saveProject(p)
    await recent(p)
    setProjects(await listProjects())
  }
  function accept(p: Project, result: RenderResult) {
    setEffect(undefined)
    const n = result.audio.channels[0].length
    const next = {
      ...p,
      enabledChannels: render && render.audio.channels.length !== result.audio.channels.length ? undefined : p.enabledChannels,
      selection: { start: Math.min(n, p.selection.start), end: Math.min(n, p.selection.end) },
      view: {
        ...p.view,
        start: Math.max(0, Math.min(p.view.start, Math.max(0, n - 32))),
        end: Math.min(n, Math.max(p.view.start + 32, p.view.end)),
      },
    }
    playOrigin.current = next.selection.start / result.audio.sampleRate
    playback.setAudio(result.audio, result.monitor)
    playback.seek(next.selection.start / result.audio.sampleRate)
    paused.current = false
    setProject(next)
    setRender(result)
    hydrated.current = true
    setSelectionSpectrum(undefined)
    return next
  }
  async function ensureWorker() {
    if (!hydrated.current && latest.current) {
      await client.request('render', { project: latest.current })
      hydrated.current = true
    }
  }
  async function mergeFiles(files: File[], append = false) {
    if (!files.length) return
    if (files.length + (append ? render?.audio.channels.length ?? 0 : 0) > 32) { setError('Please choose up to 32 mono files in total.'); return }
    await run(async signal => {
      const decoded: AudioData[] = append && render ? render.audio.channels.map(ch => ({ sampleRate: rate, channels: [ch] })) : []
      const warnings: string[] = []
      for (const file of files) {
        const result = await decodeAudio(file, { signal, onProgress: p => progress(p, 'Decoding ' + file.name),
          approveLargeAudio: async bytes => window.confirm('This recording needs ' + formatBytes(bytes) + ' of PCM memory plus editing space. Continue?') })
        decoded.push(result.audio); warnings.push(...result.warnings)
      }
      const estimated = pcmBytes(Math.max(...decoded.map(a => a.channels[0].length)), decoded.length)
      if (estimated > PCM_WARNING_BYTES && !window.confirm('The merged recording needs ' + formatBytes(estimated) + ' of PCM memory plus editing space. Continue?')) throw new DOMException('Cancelled', 'AbortError')
      const result = await client.request('merge', { files: decoded, name: append && project ? project.name.replace(/\.[^.]+$/, '') + '-channels.wav' : 'Merged channels.wav' }, progress)
      await persist(accept(result.project, result.result))
      setHint(warnings.join(' ') || 'Mono files merged in file order. Shorter channels padded with silence. A new project was created.')
    }, 'Merging audio channels')
  }
  async function openFiles(files: File[]) {
    if (files.length > 1) { await mergeFiles(files); return }
    const file = files[0]
    if (!file) return
    if (file.name.endsWith('.swarproj')) {
      try {
        await reopen(parseProject(await file.text()))
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
      return
    }
    setEffect(undefined)
    await run(async (signal) => {
      const decoded = await decodeAudio(file, {
        signal,
        maxChannels: 32,
        approveLargeAudio: async bytes => window.confirm('This recording needs ' + formatBytes(bytes) + ' of PCM memory. Edits, decoding and history need more. Continue opening?'),
        onWarning: message => setHint(message),
        onProgress: (p) => progress(p, 'Decoding recording'),
      })
      progress(0, 'Building project and waveform')
      const opened = await client.request(
        'init',
        { audio: decoded.audio, name: file.name, format: decoded.format },
        progress
      )
      const p = accept(opened.project, opened.result)
      setSpectral({ lowHz: 0, highHz: decoded.audio.sampleRate / 2 })
      await persist(p)
      setHint(decoded.warnings.join(' ') || 'Opened. Drag on the waveform to select audio.')
      setUtility(undefined)
    }, 'Opening recording')
  }
  async function reopen(p: Project) {
    setEffect(undefined)
    await run(async () => {
      const result = await client.request('render', { project: p }, progress)
      await persist(accept(p, result))
      setSpectral({ lowHz: 0, highHz: result.audio.sampleRate / 2 })
      setUtility(undefined)
      setHint('Project opened from local storage.')
    }, 'Opening project')
  }
  function channelOp(op: EditOp): EditOp {
    if ((render?.audio.channels.length ?? 0) <= 2 || ['cut', 'delete', 'paste', 'crop', 'insertSilence', 'channelOp', 'timeStretch', 'autoTrim'].includes(op.type)) return op
    return { ...op, enabledChannels: project?.enabledChannels ?? render!.audio.channels.map((_, c) => c) } as EditOp
  }
  async function commit(op: EditOp) {
    if (!project) return
    op = channelOp(op)
    await run(async () => {
      playback.endPreview()
      if (op.type === 'autoTrim') {
        await ensureWorker()
        const bounds = await client.request('trimBounds', { threshold: op.threshold, keepMs: op.keepMs })
        op = { ...op, trimStart: bounds.start }
      }
      if (op.type === 'paste') op = { ...op, clip: await client.request('retainClip', { clip: op.clip }) }
      const next = addOp(project, op),
        result = await client.request('render', { project: next }, progress)
      const delta = result.audio.channels[0].length - length
      if (['cut', 'delete', 'crop'].includes(op.type))
        next.selection = {
          start: op.type === 'crop' ? 0 : op.start,
          end: op.type === 'crop' ? result.audio.channels[0].length : op.start,
        }
      else if ('end' in op && delta)
        next.selection = { start: op.start, end: Math.max(op.start, op.end + delta) }
      if (op.type === 'crop')
        next.view = { ...next.view, start: 0, end: result.audio.channels[0].length }
      next.annotations = moveAnnotations(project.annotations ?? [], op, length, result.audio.channels[0].length)
      next.selectionHistory![next.cursor - 1].annotationsAfter = next.annotations
      next.selectionHistory![next.cursor - 1].after = { ...next.selection }
      const accepted = accept(next, result)
      setEffect(undefined)
      await persist(accepted)
      setHint(`${opName(op)} complete. Project autosaved.`)
    }, opName(op))
  }
  async function jump(cursor: number) {
    if (!project || cursor < 0 || cursor > project.ops.length || cursor === project.cursor) return
    setEffect(undefined)
    await run(async () => {
      const record = project.selectionHistory?.[cursor < project.cursor ? cursor : cursor - 1]
      const fallback = project.ops[cursor < project.cursor ? cursor : cursor - 1]
      const selection = record ? (cursor < project.cursor ? record.before : record.after) : fallback ? { start: fallback.start, end: 'end' in fallback ? fallback.end : fallback.start } : project.selection
      const annotations = record ? (cursor < project.cursor ? record.annotationsBefore : record.annotationsAfter) : project.annotations
      const p = { ...project, cursor, selection, annotations, updatedAt: Date.now() }
      const result = await client.request('render', { project: p }, progress)
      await persist(accept(p, result))
      setHint(cursor ? `History: ${opName(p.ops[cursor - 1])}` : 'Original audio')
    }, 'Replaying history')
  }
  async function copy(cut = false) {
    if (!project || !selected) return
    let clip: SourceRef | undefined
    await run(async () => {
      await ensureWorker()
      clip = await client.request('copy', project.selection)
      setClipboard(clip)
      setHint('Selection copied to the internal clipboard.')
    }, 'Copying selection')
    if (cut && clip) await commit({ type: 'cut', ...project.selection, boundaryFade: false })
  }
  function stop() {
    playback.stop()
    playback.seek(playOrigin.current)
    paused.current = false
    setPlaying(false)
  }
  function toggleLoop() {
    const enabled = !loop
    setLoop(enabled)
    if (playMode.current === 'selection' && selected) playback.setLoopRegion(project!.selection.start / rate, project!.selection.end / rate, enabled)
    else playback.setLooping(enabled)
  }
  function play(selection = false, all = false) {
    if (!project || !length) return
    const position = playback.position * rate
    const resuming = paused.current && !all
    if (!resuming) playMode.current = all ? 'all' : selection && selected ? 'selection' : 'cursor'
    playback.setAudio(render!.audio, render!.monitor)
    const from = resuming ? playback.range.start * rate : all ? 0 : project.selection.start
    const end = resuming ? playback.range.end * rate : selection && selected ? project.selection.end : length
    const start = !all && paused.current && position >= from && position < end ? position : from
    if (!resuming) playOrigin.current = start / rate
    paused.current = false
    void playback
      .play(start / rate, end / rate, loop, from / rate)
      .then(() => setPlaying(playback.isPlaying))
      .catch((e) => setError(String(e)))
  }
  const selectRange = useCallback(
    (selection: SampleRange) => {
      setProject((p) => (p ? { ...p, selection } : p))
      if (selection.start === selection.end || !playback.isPlaying)
        playback.seek(selection.start / (latest.current?.source.sampleRate ?? 44100))
    },
    [playback]
  )
  const changeView = useCallback(
    (view: Partial<Project['view']>) =>
      setProject((p) => (p ? { ...p, view: { ...p.view, ...view } } : p)),
    []
  )
  function zoom(factor: number) {
    if (project) changeView(zoomView(project.view, length, factor))
  }
  function showEffect(kind: EffectKind, initialPreset = 0) {
    if (project && (length || kind === 'insertSilence')) {
      if (kind === 'channelOp' && (render?.audio.channels.length ?? 0) > 2) { setConverter(true); return }
      playback.endPreview()
      playback.seek(project.selection.start / rate)
      setEffectPreset(initialPreset)
      setEffect(kind)
    }
  }
  function closeProject() {
    stop()
    setProject(undefined)
    setMeasurement(undefined)
    setRegionsVisible(false)
    setRender(undefined)
    setConverter(false)
    setEffect(undefined)
    hydrated.current = false
    client.cancel()
    setHint('Ready')
  }
  async function capture(): Promise<string | undefined> {
    if (!project || !selected) return 'Select a noise-only pause first, then capture.'
    let failure: string | undefined
    await run(async () => {
      try {
        await ensureWorker()
        const power = await client.request('profile', project.selection)
        const p = { ...project, noiseProfile: { power, sampleRate: rate }, updatedAt: Date.now() }
        setProject(p)
        await persist(p)
        setHint('Noiseprint captured. Select the region to reduce, then Preview or OK.')
      } catch (e) { failure = e instanceof Error ? e.message : String(e) }
    }, 'Capturing noiseprint')
    return failure
  }
  async function findProblem(kind: 'clipping' | 'glitch') {
    if (!project) return
    await run(async () => {
      await ensureWorker()
      const found = await client.request('find', { from: project.selection.end + (selected ? 1 : 0), kind })
      if (found) { selectRange(found); setHint('Next ' + kind + ' selected. Search wraps at the end.') }
      else setHint('No ' + kind + ' found.')
    }, 'Finding ' + kind)
  }
  function openMeasurement(kind: 'loudness' | 'statistics') {
    void ensureWorker().then(() => setMeasurement(kind)).catch((e) => setError(String(e)))
  }
  function addAnnotation(region: boolean) {
    if (!project || (region && !selected)) return
    const start = !region && playback.isPlaying ? Math.min(length, Math.round(playback.position * rate)) : project.selection.start
    const annotations = project.annotations ?? []
    const entry = { id: crypto.randomUUID(), name: (region ? 'Region ' : 'Marker ') + (annotations.length + 1), start, end: region ? project.selection.end : start }
    setProject({ ...project, annotations: [...annotations, entry], updatedAt: Date.now() })
    setHint(entry.name + ' inserted.')
  }
  function save() {
    if (project)
      void persist({ ...project, updatedAt: Date.now() })
        .then(() => setHint('Project saved locally.'))
        .catch((e) => setError(String(e)))
  }
  useEffect(() => {
    mounted.current = true
    const timer = setTimeout(() => {
      void listProjects()
        .then(setProjects)
        .catch((e) => setError(String(e)))
      const files = takePendingFiles('studio'),
        id = new URLSearchParams(location.search).get('project')
      if (files.length) void openFiles(files)
      else if (id)
        void readProject(id)
          .then(reopen)
          .catch((e) => setError(String(e)))
      void navigator.storage
        ?.estimate?.()
        .then((s) =>
          setStorage(s.quota ? `${formatBytes(Math.max(0, s.quota - (s.usage ?? 0)))} free` : '')
        )
        .catch(() => {})
    }, 0)
    return () => {
      clearTimeout(timer)
      mounted.current = false
      abort.current?.abort()
      client.cancel()
      playback.dispose()
    }
    // Project handoff is consumed once on mount, including under StrictMode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!project || busy) return
    const timer = setTimeout(() => {
      void saveProject(project).catch((e) => setError(`Autosave failed: ${String(e)}`))
    }, 400)
    return () => clearTimeout(timer)
  }, [project, busy])
  useEffect(() => {
    if (!project || !selected || busy) return
    let activeResult = true
    const timer = setTimeout(() => {
      void client
        .request('spectrum', project.selection)
        .then((s) => {
          if (activeResult) setSelectionSpectrum(s)
        })
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(timer)
      activeResult = false
    }
  }, [project?.selection.start, project?.selection.end, render, busy, client, selected])
  useEffect(() => {
    const timer = setInterval(() => setPlaying(playback.isPlaying), 150)
    return () => clearInterval(timer)
  }, [playback])
  useEffect(() => {
    document.title = `NeeruAI - [${project?.name ?? 'Untitled'}]`
  }, [project?.name])

  const item = (
    label: string,
    action: () => void,
    key?: string,
    disabled = false,
    hintText?: string
  ): MenuItem => ({ label, action, key, disabled, hint: hintText ?? label })
  const fx = (label: string, kind: EffectKind) =>
    item(label, () => showEffect(kind), undefined, !project || (!length && kind !== 'insertSilence'))
  const sub = (label: string, submenu: MenuItem[]): MenuItem => ({ label, submenu, action: () => {} })
  const menus: Record<string, MenuItem[]> = {
    File: [
      item(
        'New…',
        () => {
          setValue('1')
          setUtility('new')
        },
        'Ctrl+N'
      ),
      item('Open…', () => input.current?.click(), 'Ctrl+O'),
      item('Open project…', () => setUtility('projects')),
      item('Open project file…', () => projectInput.current?.click()),
      item('Close', closeProject, undefined, !project),
      item('Delete project…', () => setUtility('deleteProject'), undefined, !project),
      null,
      item('Save', save, 'Ctrl+S', !project),
      item(
        'Save As…',
        () => {
          setValue(project?.name ?? '')
          setUtility('rename')
        },
        undefined,
        !project
      ),
      item(
        'Export project file…',
        () => {
          if (project)
            void saveBlob(new Blob([serializeProject(project)], { type: 'application/json' }), {
              suggestedName: project.name.replace(/\.[^.]+$/, '') + '.swarproj',
              mimeType: 'application/json',
            }).catch((e) => setError(String(e)))
        },
        undefined,
        !project
      ),
      item('Export / Render As…', () => setUtility('export'), undefined, !project || !length),
      null,
      item('Recent projects', () => setUtility('projects')),
      item('Properties…', () => setUtility('properties'), 'Ctrl+Shift+P', !project),
      null,
      item('Back to home', () => void navigate('/')),
    ],
    Edit: [
      item(
        `Undo${project?.cursor ? ` ${opName(project.ops[project.cursor - 1])}` : ''}`,
        () => void jump(project!.cursor - 1),
        'Ctrl+Z',
        !project?.cursor
      ),
      item(
        `Redo${
          project && project.cursor < project.ops.length
            ? ` ${opName(project.ops[project.cursor])}`
            : ''
        }`,
        () => void jump(project!.cursor + 1),
        'Ctrl+Y',
        !project || project.cursor === project.ops.length
      ),
      { label: 'Undo/Redo History', action: () => setHistory((v) => !v), checked: history },
      null,
      item('Cut', () => void copy(true), 'Ctrl+X', !selected),
      item('Copy', () => void copy(), 'Ctrl+C', !selected),
      item(
        'Paste',
        () => {
          if (project && clipboard)
            void commit({
              type: 'paste',
              ...project.selection,
              clip: clipboard,
              boundaryFade: false,
            })
        },
        'Ctrl+V',
        !project || !clipboard
      ),
      item(
        'Delete (Clear)',
        () => {
          if (project) void commit({ type: 'delete', ...project.selection, boundaryFade: false })
        },
        'Del',
        !selected
      ),
      ...((render?.audio.channels.length ?? 0) > 2 ? [item('Delete to silence', () => void commit({ type: 'silence', ...range }), undefined, !selected)] : []),
      item(
        'Trim / Crop',
        () => {
          if (project) void commit({ type: 'crop', ...project.selection })
        },
        'Ctrl+T',
        !selected
      ),
      null,
      item('Select All', () => selectRange({ start: 0, end: length }), 'Ctrl+A', !project),
      item(
        'Select None',
        () =>
          selectRange({ start: project?.selection.start ?? 0, end: project?.selection.start ?? 0 }),
        undefined,
        !project
      ),
      item(
        'Go To…',
        () => {
          setValue('0')
          setUtility('goto')
        },
        undefined,
        !project
      ),
    ],
    View: [
      sub('Toolbars', [{ label: 'Restoration Pro', checked: proTools, action: () => setProTools((v) => !v) }]),
      { label: 'Time Display', checked: timeVisible, action: () => setTimeVisible((v) => !v) },
      { label: 'Play Meters', checked: meters, action: () => setMeters((v) => !v) },
      {
        label: 'Spectrum Analysis',
        checked: spectrumVisible,
        action: () => setSpectrumVisible((v) => !v),
      },
      { label: 'Status Bar', checked: status, action: () => setStatus((v) => !v) },
      null,
      item('Zoom In', () => zoom(0.5), '↑', !project),
      item('Zoom Out', () => zoom(2), '↓', !project),
      item('Zoom Fit', () => changeView({ start: 0, end: length }), undefined, !project),
      item('Zoom Selection', () => changeView(project!.selection), undefined, !selected),
      {
        label: 'Spectrogram',
        checked: project?.view.spectrogram,
        disabled: !project,
        action: () => changeView({ spectrogram: !project?.view.spectrogram }),
      },
      { label: 'Auto-scroll playback', checked: follow, action: () => setFollow((v) => !v) },
    ],
    Insert: [item('Audio Channel…', () => channelInput.current?.click(), undefined, !project), fx('Silence…', 'insertSilence'), item('Marker', () => addAnnotation(false), 'M', !project), item('Region from selection', () => addAnnotation(true), undefined, !selected)],
    Special: [
      item(
        'Repair this click',
        () => {
          if (project)
            void commit({
              type: 'declick',
              start: Math.max(0, project.selection.start - Math.round(rate * 0.03)),
              end: Math.min(length, project.selection.start + Math.round(rate * 0.03)),
              sensitivity: 1,
            })
        },
        undefined,
        !project
      ),
    ],
    Process: [
      fx('Auto Trim / Crop…', 'autoTrim'),
      fx('Channel Converter…', 'channelOp'),
      fx('DC Offset…', 'dc'),
      sub('EQ', [fx('Parametric…', 'eq')]),
      sub('Filter', [fx('High-pass / Low-pass…', 'filter')]),
      sub('Fade', [item('In', () => void commit({ type: 'fade', ...range, direction: 'in', shape: 'log' }), undefined, !length), item('Out', () => void commit({ type: 'fade', ...range, direction: 'out', shape: 'log' }), undefined, !length), fx('Graphic…', 'fade')]),
      fx('Normalize…', 'normalize'),
      item('Normalize to LUFS…', () => showEffect('normalize', 1), undefined, !length),
      fx('Reverse…', 'reverse'),
      fx('Time Stretch…', 'timeStretch'),
      fx('Volume…', 'gain'),
    ],
    Effects: [
      sub('Dynamics', [fx('Compressor…', 'compress')]),
      sub('Pitch', [fx('Shift…', 'pitchShift')]),
      fx('Limiter…', 'limit'),
    ],
    Tools: [
      fx('DeHum…', 'dehum'),
      fx('DeHiss…', 'dehiss'),
      fx('DeClipper…', 'declip'),
      fx('DeClicker / DeCrackler…', 'declick'),
      item('Loudness Meters…', () => openMeasurement('loudness'), undefined, !length),
      item('Statistics…', () => openMeasurement('statistics'), undefined, !length),
      item('Find Clipping', () => void findProblem('clipping'), undefined, !length),
      item('Find Glitch', () => void findProblem('glitch'), undefined, !length),
      item('Regions List…', () => setRegionsVisible(true), undefined, !project),
      sub('Repair', [fx('Copy Other Channel / Interpolate / Replace…', 'repair')]),
      fx('Noise Reduction…', 'denoise'),
      fx('Click and Crackle Removal…', 'declick'),
      fx('Clipped Peak Restoration…', 'declip'),
      item('Vinyl Restoration…', () => showEffect('autoRestore', 1), undefined, !length),
      fx('Hum Removal…', 'dehum'),
      fx('Spectral Attenuation…', 'spectralAttenuate'),
      fx('Spectral Repair…', 'spectralRepair'),
      fx('Auto Restore…', 'autoRestore'),
      null,
      item('Batch Processing…', () => setUtility('batch')),
    ],
    Options: [item('Preferences…', () => setUtility('preferences'))],
    Window: [item('Cascade', () => setArrangement('cascade'), undefined, !project), item('Tile', () => setArrangement('tile'), undefined, !project), item(project?.name ?? '(no file open)', () => { document.querySelector<HTMLElement>('[data-testid=studio-waveform]')?.focus() }, undefined, !project)],
    Help: [
      item('Keyboard shortcuts', () => setUtility('help'), 'F1'),
      item('About NeeruAI…', () => setUtility('about')),
    ],
  }
  const invoke = (entry: MenuItem) => {
    if (entry && !entry.disabled && !busy) {
      setMenu(undefined)
      setContext(undefined)
      entry.action()
    }
  }
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(undefined)
        setContext(undefined)
        if (effect && !busy) { playback.endPreview(); if (render) playback.setAudio(render.audio); if (project) playback.seek(project.selection.start / rate); setEffect(undefined) }
        return
      }
      if (
        (e.target as HTMLElement).closest('input,select,textarea,[contenteditable=true]') ||
        busy ||
        utility
      )
        return
      const ctrl = e.ctrlKey || e.metaKey,
        key = e.key.toLowerCase()
      if (effect && !((ctrl && key === 'a') || [' ', 'home', 'end'].includes(key))) return
      const menuKeys: Record<string, [string, string]> = {
        n: ['File', 'New…'],
        o: ['File', 'Open…'],
        s: ['File', 'Save'],
        x: ['Edit', 'Cut'],
        c: ['Edit', 'Copy'],
        v: ['Edit', 'Paste'],
        t: ['Edit', 'Trim / Crop'],
        a: ['Edit', 'Select All'],
      }
      if (ctrl && e.shiftKey && key === 'p') {
        e.preventDefault(); if (project) setUtility('properties')
      } else if (ctrl && menuKeys[key]) {
        e.preventDefault()
        const [m, label] = menuKeys[key]
        invoke(menus[m].find((x) => x?.label === label) ?? null)
      } else if (ctrl && (key === 'z' || key === 'y')) {
        e.preventDefault()
        if (project) void jump(project.cursor + (key === 'y' || e.shiftKey ? 1 : -1))
      } else if (ctrl && key === 'l') {
        e.preventDefault()
        toggleLoop()
      } else if (key === 'delete') {
        e.preventDefault()
        invoke(menus.Edit.find((x) => x?.label === 'Delete (Clear)') ?? null)
      } else if (key === ' ') {
        e.preventDefault()
        if (playing) stop()
        else play(selected)
      } else if (key === 'home' || key === 'end') {
        e.preventDefault()
        const pos = key === 'home' ? 0 : length
        selectRange(e.shiftKey && project ? { start: key === 'home' ? 0 : project.selection.start, end: key === 'home' ? project.selection.end : length } : { start: pos, end: pos })
        if (!e.shiftKey) playback.seek(pos / rate)
      } else if (key === 'arrowup' || key === 'arrowdown') {
        e.preventDefault()
        zoom(key === 'arrowup' ? 0.5 : 2)
      } else if (key === 'm' && !ctrl) {
        e.preventDefault(); addAnnotation(false)
      } else if (key === 'f1') {
        e.preventDefault()
        setUtility('help')
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  const toolbar = (
    name: IconName,
    label: string,
    action: () => void,
    disabled = false,
    pressed?: boolean
  ) => (
    <ClassicButton
      key={label}
      aria-label={label}
      title={label}
      disabled={disabled || !!busy}
      aria-pressed={pressed}
      onMouseEnter={() => setHint(label)}
      onClick={action}
    >
      <Icon name={name} />
    </ClassicButton>
  )
  const contextEntries = [
    ...['Cut', 'Copy', 'Paste', 'Delete (Clear)', 'Trim / Crop', 'Select All'].map((label) => menus.Edit.find((entry) => entry?.label === label) ?? null),
    item('Play', () => play(selected), undefined, !length),
    item('Properties…', () => setUtility('properties')),
  ]
  function menuList(entries: MenuItem[]) {
    return entries.map((entry, i) => entry ? <div className={entry.submenu ? 'submenu-anchor' : 'menu-entry'} key={entry.label}>
      <button role="menuitem" aria-label={entry.label} aria-haspopup={entry.submenu ? 'menu' : undefined}
        disabled={entry.disabled || !!busy}
        onMouseEnter={() => setHint(entry.hint ?? entry.label)}
        onClick={(e) => { if (entry.submenu) e.currentTarget.parentElement?.classList.toggle('submenu-open'); else invoke(entry) }}
        onKeyDown={(e) => {
          if (entry.submenu && (e.key === 'ArrowRight' || e.key === 'Enter')) {
            e.preventDefault(); e.stopPropagation(); e.currentTarget.parentElement?.classList.add('submenu-open')
            e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('.classic-submenu button:not(:disabled)')?.focus()
          } else if (e.key === 'ArrowLeft' && e.currentTarget.closest('.classic-submenu')) {
            e.preventDefault(); e.stopPropagation(); const anchor = e.currentTarget.closest('.classic-submenu')!.parentElement!; anchor.classList.remove('submenu-open'); anchor.querySelector<HTMLButtonElement>(':scope > button')?.focus()
          }
        }}>
        <span className="menu-check">{entry.checked ? '✓' : ''}</span><span>{entry.label}</span>
        <span className="accelerator">{entry.submenu ? '▶' : entry.key}</span>
      </button>
      {entry.submenu && <div role="menu" className="classic-menu classic-submenu">{menuList(entry.submenu)}</div>}
    </div> : <hr key={i} />)
  }
  return (
    <div
      className="classic studio-root"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!busy) void openFiles([...e.dataTransfer.files])
      }}
    >
      <input
        ref={input}
        aria-label="Open audio file"
        multiple
        type="file"
        accept="audio/*,.wav,.flac,.mp3,.m4a,.aac,.ogg,.opus"
        hidden
        onChange={(e) => {
          void openFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <input ref={channelInput} type="file" multiple hidden accept="audio/*,.wav,.flac" aria-label="Insert audio channels" onChange={e => { void mergeFiles([...(e.target.files ?? [])], true); e.target.value = '' }} />
      <input
        ref={projectInput}
        aria-label="Open project file"
        type="file"
        accept=".swarproj"
        hidden
        onChange={(e) => {
          void openFiles([...(e.target.files ?? [])]).catch((err) => setError(String(err)))
          e.target.value = ''
        }}
      />
      <div className="classic-title app-title">
        <span>
          <span className="app-mark">∿</span> NeeruAI - [{project?.name ?? 'Untitled'}]
        </span>
        <span className="mobile-credit">by Ujjwal</span>
        <span className="title-description">Audio Restoration Studio · by Ujjwal</span>
      </div>
      <nav
        className="classic-menubar"
        aria-label="Studio menus"
        onKeyDown={(e) => {
          const button = (e.target as HTMLElement).closest('button')
          if (!button) return
          const parent = button.closest('.menu-anchor')!,
            trigger = parent.querySelector<HTMLButtonElement>(':scope > button')!
          const inside = button.getAttribute('role') === 'menuitem'
          if (e.key === 'Escape') {
            setMenu(undefined)
            trigger.focus()
            e.preventDefault()
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!inside) {
              setMenu(trigger.textContent ?? undefined)
              requestAnimationFrame(() =>
                parent
                  .querySelector<HTMLButtonElement>('.classic-menu button:not(:disabled)')
                  ?.focus()
              )
            } else {
              const items = [
                ...button.closest('[role=menu]')!.querySelectorAll<HTMLButtonElement>(
                  ':scope > .menu-entry > button:not(:disabled), :scope > .submenu-anchor > button:not(:disabled)'
                ),
              ]
              items[
                (items.indexOf(button) + (e.key === 'ArrowDown' ? 1 : items.length - 1)) %
                  items.length
              ]?.focus()
            }
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault()
            const triggers = [
              ...e.currentTarget.querySelectorAll<HTMLButtonElement>('.menu-anchor > button'),
            ]
            const next =
              triggers[
                (triggers.indexOf(trigger) + (e.key === 'ArrowRight' ? 1 : triggers.length - 1)) %
                  triggers.length
              ]
            next.focus()
            if (menu) setMenu(next.textContent ?? undefined)
          }
        }}
      >
        {Object.keys(menus).map((name) => (
          <div className="menu-anchor" key={name}>
            <button
              aria-haspopup="menu"
              aria-expanded={menu === name}
              className={cx(menu === name && 'active')}
              onClick={() => setMenu((v) => (v === name ? undefined : name))}
              onMouseEnter={() => {
                if (menu) setMenu(name)
              }}
            >
              {name}
            </button>
            {menu === name && (
              <div role="menu" className="classic-menu">
                {menuList(menus[name])}
              </div>
            )}
          </div>
        ))}
      </nav>
      {(menu || context) && (
        <div
          className="menu-dismiss"
          onPointerDown={() => {
            setMenu(undefined)
            setContext(undefined)
          }}
        />
      )}
      <div className="toolbar">
        <span className="gripper" />
        {toolbar('new', 'New', () => {
          setValue('1')
          setUtility('new')
        })}
        {toolbar('open', 'Open', () => input.current?.click())}
        {toolbar('save', 'Save', save, !project)}
        <i />
        {toolbar('cut', 'Cut', () => void copy(true), !selected)}
        {toolbar('copy', 'Copy', () => void copy(), !selected)}
        {toolbar(
          'paste',
          'Paste',
          () => {
            if (project && clipboard)
              void commit({
                type: 'paste',
                ...project.selection,
                clip: clipboard,
                boundaryFade: false,
              })
          },
          !project || !clipboard
        )}
        {toolbar(
          'crop',
          'Trim / Crop',
          () => {
            if (project) void commit({ type: 'crop', ...project.selection })
          },
          !selected
        )}
        {toolbar(
          'delete',
          'Delete',
          () => {
            if (project) void commit({ type: 'delete', ...project.selection, boundaryFade: false })
          },
          !selected
        )}
        <i />
        {toolbar('undo', 'Undo', () => void jump(project!.cursor - 1), !project?.cursor)}
        {toolbar(
          'redo',
          'Redo',
          () => void jump(project!.cursor + 1),
          !project || project.cursor === project.ops.length
        )}
        <i />
        {toolbar('select', 'Edit tool', () => setTool('select'), false, tool === 'select')}
        {toolbar('zoom', 'Magnify tool', () => setTool('zoom'), false, tool === 'zoom')}
        <i />
        {toolbar('normalize', 'Normalize', () => showEffect('normalize'), !length)}
        {toolbar('noise', 'Noise Reduction', () => showEffect('denoise'), !length)}
        {toolbar('click', 'Click Removal', () => showEffect('declick'), !length)}
      </div>
      <div className="toolbar transport-toolbar">
        <span className="gripper" />
        {toolbar('playAll', 'Play All', () => play(false, true), !length)}
        {toolbar('play', 'Play Selection', () => play(true), !length)}
        {toolbar(
          'pause',
          'Pause',
          () => {
            if (paused.current) play(playMode.current === 'selection')
            else { playback.pause(); paused.current = true; setPlaying(false) }
          },
          !playing && !paused.current
        )}
        {toolbar('stop', 'Stop', stop, !length)}
        <i />
        {toolbar(
          'start',
          'Go to Start',
          () => {
            selectRange({ start: 0, end: 0 })
            playback.seek(0)
          },
          !project
        )}
        {toolbar(
          'rewind',
          'Rewind',
          () => {
            const start = Math.max(0, Math.round(playback.position * rate) - 5 * rate)
            selectRange({ start, end: start })
            playback.seek(start / rate)
          },
          !project
        )}
        {toolbar(
          'forward',
          'Forward',
          () => {
            const start = Math.min(length, Math.round(playback.position * rate) + 5 * rate)
            selectRange({ start, end: start })
            playback.seek(start / rate)
          },
          !project
        )}
        {toolbar(
          'end',
          'Go to End',
          () => {
            selectRange({ start: length, end: length })
            playback.seek(length / rate)
          },
          !project
        )}
        <i />
        {toolbar('loop', 'Loop selection', toggleLoop, !project, loop)}
        <span className="transport-hint">
          {playing ? 'Playing' : paused.current ? 'Paused' : 'Stopped'} {loop ? '· Loop' : ''}
        </span>
      </div>
      {proTools && <div className="toolbar pro-tools" role="toolbar" aria-label="Restoration Pro">
        <span className="gripper" /><span className="toolbar-label">Restoration Pro</span>
        {toolbar('hum', 'DeHum', () => showEffect('dehum'), !length)}
        {toolbar('hiss', 'DeHiss', () => showEffect('dehiss'), !length)}
        {toolbar('declip', 'DeClipper', () => showEffect('declip'), !length)}
        {toolbar('click', 'DeClicker / DeCrackler', () => showEffect('declick'), !length)}<i />
        {toolbar('loudness', 'Loudness Meters', () => openMeasurement('loudness'), !length)}
        {toolbar('normalize', 'Normalize to LUFS', () => showEffect('normalize', 1), !length)}
        {toolbar('statistics', 'Statistics', () => openMeasurement('statistics'), !length)}
        {toolbar('findClip', 'Find Clipping', () => void findProblem('clipping'), !length)}
        {toolbar('findGlitch', 'Find Glitch', () => void findProblem('glitch'), !length)}<i />
        {toolbar('crop', 'Auto Trim / Crop', () => showEffect('autoTrim'), !length)}
        {toolbar('repair', 'Repair short selection', () => showEffect('repair'), !selected)}
        {toolbar('marker', 'Insert marker', () => addAnnotation(false), !project)}
        {toolbar('regions', 'Regions List', () => setRegionsVisible(true), !project)}
        {toolbar('channels', 'Channel Converter', () => showEffect('channelOp'), !length)}
      </div>}
      {error && (
        <div className="studio-error" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            ×
          </button>
        </div>
      )}
      <div className={`mdi-workspace ${arrangement} ${(render?.audio.channels.length ?? 0) > 2 ? "multichannel-workspace" : ""}`}>
        {project && render ? (
          <>
            <div className="editor-column">
              <WaveEditor
                audio={render.audio}
                project={project}
                overview={render.overview}
                client={client}
                playback={playback}
                tool={tool}
                loop={loop}
                follow={follow}
                spectralSettings={spectralSettings}
                spectral={spectral}
                onSpectral={setSpectral}
                onChannels={enabledChannels => setProject(p => p ? { ...p, enabledChannels, updatedAt: Date.now() } : p)}
                onView={changeView}
                onSelection={selectRange}
                onPlay={() => play(true)}
                onStop={stop}
                onLoop={toggleLoop}
                onClose={closeProject}
                onContext={(x, y) =>
                  setContext({
                    x: Math.min(x, window.innerWidth - 205),
                    y: Math.min(y, window.innerHeight - 355),
                  })
                }
              />
              {project.view.spectrogram && (
                <div className="spectrogram-settings">
                  <label>
                    FFT{' '}
                    <select
                      value={spectralSettings.size}
                      onChange={(e) =>
                        setSpectralSettings((s) => ({ ...s, size: +e.target.value }))
                      }
                    >
                      {[1024, 2048, 4096, 8192].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Range{' '}
                    <select
                      value={spectralSettings.rangeDb}
                      onChange={(e) =>
                        setSpectralSettings((s) => ({ ...s, rangeDb: +e.target.value }))
                      }
                    >
                      {[60, 80, 90, 100, 120].map((n) => (
                        <option key={n} value={n}>
                          {n} dB
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={spectralSettings.log}
                      onChange={(e) =>
                        setSpectralSettings((s) => ({ ...s, log: e.target.checked }))
                      }
                    />{' '}
                    Log frequency
                  </label>
                  <ClassicButton onClick={() => showEffect('spectralAttenuate')}>
                    Attenuate…
                  </ClassicButton>
                  <ClassicButton onClick={() => showEffect('spectralRepair')}>
                    Repair…
                  </ClassicButton>
                </div>
              )}
            </div>
            <Scopes
              playback={playback}
              spectrum={selectionSpectrum ?? render.spectrum}
              rate={rate}
              meters={meters}
              analyser={spectrumVisible}
              time={timeVisible}
              cursor={project.selection.start}
            />
            {history && (
              <aside className="history-dock">
                <div className="dock-caption">Undo / Redo History</div>
                <ol>
                  <li>
                    <button
                      className={project.cursor === 0 ? 'current' : ''}
                      onClick={() => void jump(0)}
                    >
                      Original recording
                    </button>
                  </li>
                  {project.ops.map((op, i) => (
                    <li key={i}>
                      <button
                        className={cx(
                          project.cursor === i + 1 && 'current',
                          i >= project.cursor && 'undone'
                        )}
                        onClick={() => void jump(i + 1)}
                      >
                        {i + 1}. {opName(op)}
                      </button>
                    </li>
                  ))}
                </ol>
                <p>
                  {project.cursor} / {project.ops.length} edits · locally saved
                </p>
              </aside>
            )}
          </>
        ) : (
          <div className="studio-landing">
            <div className="landing-title">NeeruAI</div>
            <p>
              Choose <b>File › Open…</b> to edit a recording,
              <br />
              or drag an audio file into this window.
            </p>
            <ClassicButton onClick={() => input.current?.click()}>Open recording…</ClassicButton>
            {projects.length > 0 && (
              <div className="recent-projects">
                <div className="dock-caption">Recent local projects</div>
                {projects.slice(0, 8).map((p) => (
                  <button key={p.id} onClick={() => void reopen(p)}>
                    ▤ {p.name}
                    <small>{new Date(p.updatedAt).toLocaleString()}</small>
                  </button>
                ))}
              </div>
            )}
            <p className="landing-note">
              Non-destructive editing · Local processing · WAV / MP3 / FLAC
            </p>
          </div>
        )}
      </div>
      {status && (
        <footer className="classic-status">
          <span className="status-hint" role="status">
            {hint}
          </span>
          <span>{rate.toLocaleString()} Hz</span>
          <span>{project?.source.bitDepth ? `${project.source.bitDepth} bit${project.source.float ? ' float' : ''}` : 'Depth unknown'}</span>
          <span>{(render?.audio.channels.length ?? 0) > 2 ? render!.audio.channels.length + ' ch' : render?.audio.channels.length === 2 ? 'Stereo' : 'Mono'}</span>
          <span data-testid="studio-duration">{timeLabel(length / rate)}</span>
          <span>{storage || 'Local storage'}</span>
        </footer>
      )}
      {context && (
        <div
          role="menu"
          className="classic-menu context-menu"
          style={{ left: context.x, top: context.y }}
        >
          {menuList(contextEntries)}
        </div>
      )}
      {regionsVisible && project && render && <Regions items={project.annotations ?? []} audio={render.audio} onChange={(annotations) => setProject({ ...project, annotations, updatedAt: Date.now() })} onSelect={selectRange} onClose={() => setRegionsVisible(false)} />}
      {measurement && project && <Measurements kind={measurement} client={client} playback={playback} range={range} revision={render} onClose={() => setMeasurement(undefined)} />}
      {effect && project && (
        <EffectDialog
          key={`${effect}:${effectPreset}`}
          kind={effect}
          initialPreset={effectPreset}
          range={
            effect === 'channelOp' || effect === 'autoTrim'
              ? { start: 0, end: length }
              : effect === 'insertSilence'
              ? { start: project.selection.start, end: project.selection.start }
              : range
          }
          rate={rate}
          profile={project.noiseProfile?.power ?? []}
          spectral={{ ...spectral, size: spectralSettings.size }}
          busy={!!busy}
          onCapture={capture}
          canCapture={selected}
          channelCount={render?.audio.channels.length ?? 1}
          onClose={() => {
            playback.endPreview()
            playback.setAudio(render!.audio)
            playback.seek(project.selection.start / rate)
            setEffect(undefined)
          }}
          onCommit={(op) => void commit(op)}
          onBypass={(b) => playback.bypass(b)}
          onPreview={(op, bypass) => {
            void run(async () => {
              await ensureWorker()
              const p = await client.request('preview', { op: channelOp(op) }, progress)
              await playback.startPreview(p.wet, p.dry, bypass, p.wetMonitor, p.dryMonitor)
              setPlaying(true)
            }, 'Preparing effect preview')
          }}
        />
      )}
      {converter && render && project && <ChannelConverter audio={render.audio} name={project.name} onClose={() => setConverter(false)} onCommit={op => { setConverter(false); void commit(op) }} />}
      {utility === 'export' && project && render && (
        <ExportDialog
          audio={render.audio}
          source={project.source}
          peak={render.peak}
          name={project.name}
          selection={project.selection}
          onClose={() => setUtility(undefined)}
        />
      )}
      {utility === 'batch' && (
        <BatchDialog
          ops={project?.ops.slice(0, project.cursor) ?? []}
          onClose={() => setUtility(undefined)}
        />
      )}
      {utility && !['export', 'batch'].includes(utility) && (
        <ClassicDialog
          title={
            {
              deleteProject: 'Delete Project',
              projects: 'Open Project',
              properties: 'Properties',
              help: 'Keyboard Shortcuts',
              about: 'About NeeruAI…',
              goto: 'Go To',
              new: 'New Recording',
              rename: 'Save Project As',
              preferences: 'Preferences',
              export: '',
              batch: '',
            }[utility]
          }
          onClose={() => setUtility(undefined)}
        >
          {utility === 'deleteProject' && project && <>
            <p>Delete “{project.name}” and its saved history from this browser? Audio shared by other projects is kept. Exported files are kept.</p>
            <div className="dialog-footer"><ClassicButton onClick={() => {
              const id = project.id
              closeProject(); setUtility(undefined)
              void deleteProject(id).then(() => removeRecent(id)).then(() => listProjects()).then(setProjects).catch((e) => setError(String(e)))
            }}>Delete project</ClassicButton><ClassicButton onClick={() => setUtility(undefined)}>Cancel</ClassicButton></div>
          </>}
          {utility === 'projects' && (
            <div className="project-list">
              <p>
                Projects and original audio are kept in this browser on this device. A .swarproj
                file references that local audio.
              </p>
              {projects.length ? (
                projects.map((p) => (
                  <ClassicButton key={p.id} onClick={() => void reopen(p)}>
                    {p.name} — {new Date(p.updatedAt).toLocaleString()}
                  </ClassicButton>
                ))
              ) : (
                <p>No saved projects yet.</p>
              )}
            </div>
          )}
          {utility === 'properties' && project && render && (
            <dl className="properties">
              <dt>Project</dt>
              <dd>{project.name}</dd>
              <dt>Original file</dt>
              <dd>{project.source.fileName}</dd>
              <dt>Sample rate</dt>
              <dd>{rate.toLocaleString()} Hz</dd>
              <dt>Original depth</dt><dd>{project.source.bitDepth ? `${project.source.bitDepth} bit${project.source.float ? ' float' : ''}` : 'Unknown (compressed source)'}</dd>
              <dt>Working depth</dt>
              <dd>32 bit float (source import decoded to PCM)</dd>
              <dt>Channels</dt>
              <dd>{render.audio.channels.length}</dd>
              <dt>Frames / duration</dt>
              <dd>
                {length.toLocaleString()} / {timeLabel(length / rate)}
              </dd>
              <dt>Source storage</dt>
              <dd>{project.source.opfsPath ? 'Device file storage' : 'Browser database'}</dd>
              <dt>History</dt>
              <dd>
                {project.cursor} of {project.ops.length} operations
              </dd>
            </dl>
          )}
          {utility === 'help' && (
            <>
              <p>{shortcuts}</p>
              <p>
                Drag selects; Shift+click extends; double-click selects all. Ctrl+wheel zooms around
                the pointer; wheel pans. Magnify tool: drag a range to zoom. Touch: one finger
                selects, pinch zooms, two fingers pan, long press opens the context menu.
              </p>
              <p>
                Tools › Noise Reduction: capture a noise-only pause, then select all, Preview and
                OK. Spectrogram rectangles set time and frequency together. Click history entries to
                revisit an edit. All processes are local.
              </p>
            </>
          )}
          {utility === 'about' && (
            <>
              <b>NeeruAI</b><p>Version {version} · by Ujjwal</p><p>With React, Vite, Tailwind, Mediabunny, FFmpeg, Capacitor, idb, dnd-kit, Lucide and the open-source DSP contributors. See Help &amp; licences for notices.</p>
              <p>
                Classic audio editing with local restoration DSP. Original interface artwork; no
                vendor names, logos or assets. Automatic restoration uses signal processing, not a
                neural model.
              </p>
              <p>
                Source audio is unchanged. Projects autosave locally; exported project files do not
                embed audio. Keep the original recording backed up.
              </p>
            </>
          )}
          {utility === 'preferences' && (
            <fieldset>
              <legend>Display</legend>
              <label className="parameter">
                Waveform scale{' '}
                <select
                  value={project?.view.scale ?? 'linear'}
                  onChange={(e) => changeView({ scale: e.target.value as 'db' | 'linear' })}
                  disabled={!project}
                >
                  <option value="linear">Percent (linear)</option>
                  <option value="db">dB (−60 to 0)</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={follow}
                  onChange={(e) => setFollow(e.target.checked)}
                />{' '}
                Auto-scroll during playback
              </label>
              <label className="parameter">
                Waveform colour{' '}
                <input
                  type="color"
                  value={project?.view.waveColor ?? '#000080'}
                  disabled={!project}
                  onChange={(e) => changeView({ waveColor: e.target.value })}
                />
              </label>
              <label className="parameter">
                Paper colour{' '}
                <input
                  type="color"
                  value={project?.view.paperColor ?? '#ffffff'}
                  disabled={!project}
                  onChange={(e) => changeView({ paperColor: e.target.value })}
                />
              </label>
              <p>Studio uses its own classic light colour scheme. The app theme is unchanged.</p>
            </fieldset>
          )}
          {['goto', 'new', 'rename'].includes(utility) && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (utility === 'goto') {
                  const sample = Math.max(0, Math.min(length, Math.round(Number(value) * rate)))
                  if (!Number.isFinite(sample)) return
                  selectRange({ start: sample, end: sample })
                  playback.seek(sample / rate)
                  setUtility(undefined)
                } else if (utility === 'rename' && project && value.trim()) {
                  const next = {
                    ...project,
                    id: crypto.randomUUID(),
                    name: value.trim(),
                    updatedAt: Date.now(),
                  }
                  setProject(next)
                  void persist(next)
                    .then(() => setUtility(undefined))
                    .catch((e) => setError(String(e)))
                } else if (utility === 'new' && Number(value) > 0 && Number(value) <= 600)
                  void run(async () => {
                    const audio: AudioData = {
                      sampleRate: 44100,
                      channels: [
                        new Float32Array(Math.round(Number(value) * 44100)),
                        new Float32Array(Math.round(Number(value) * 44100)),
                      ],
                    }
                    const result = await client.request(
                      'init',
                      { audio, name: 'Untitled.wav' },
                      progress
                    )
                    await persist(accept(result.project, result.result))
                    setUtility(undefined)
                  }, 'Creating recording')
              }}
            >
              <label className="parameter">
                {utility === 'rename'
                  ? 'Project name'
                  : utility === 'new'
                  ? 'Silence length (seconds, stereo 44.1 kHz)'
                  : 'Position (seconds)'}
                <input
                  autoFocus
                  required
                  type={utility === 'rename' ? 'text' : 'number'}
                  min={utility === 'new' ? 0.001 : 0}
                  max={utility === 'new' ? 600 : length / rate}
                  step="any"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <div className="dialog-footer">
                <ClassicButton type="submit">OK</ClassicButton>
                <ClassicButton onClick={() => setUtility(undefined)}>Cancel</ClassicButton>
              </div>
            </form>
          )}
          {!['goto', 'new', 'rename', 'deleteProject'].includes(utility) && (
            <div className="dialog-footer">
              <ClassicButton onClick={() => setUtility(undefined)}>Close</ClassicButton>
            </div>
          )}
        </ClassicDialog>
      )}
      {busy && (
        <ClassicDialog
          title="Processing…"
          onClose={() => {
            abort.current?.abort()
            client.cancel()
            hydrated.current = false
          }}
        >
          <p>{busy.stage}</p>
          <ProgressBar value={busy.fraction} label="Processing" />
          <div className="dialog-footer">
            <ClassicButton
              onClick={() => {
                abort.current?.abort()
                client.cancel()
                hydrated.current = false
              }}
            >
              Cancel
            </ClassicButton>
          </div>
        </ClassicDialog>
      )}
    </div>
  )
}
