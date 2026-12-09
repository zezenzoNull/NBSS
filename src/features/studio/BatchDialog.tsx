import { useEffect, useRef, useState } from 'react'
import { decodeAudio } from '../audio/io/decode'
import { exportAudio } from '../audio/io/export'
import { AudioWorkerClient } from '../audio/workerClient'
import { buildSettings, type Preset } from '../audio/dsp'
import { ProgressBar } from '../../components/ui'
import { StudioClient } from './client'
import type { EditOp } from './project'
import ClassicDialog, { ClassicButton } from './ClassicDialog'
type Row = { file: File; state: string; fraction: number }
export default function BatchDialog({ ops, onClose }: { ops: EditOp[]; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>([]),
    [preset, setPreset] = useState<Preset>('balanced'),
    [mode, setMode] = useState('automatic')
  const [busy, setBusy] = useState(false),
    [directory, setDirectory] = useState<FileSystemDirectoryHandle>(),
    [message, setMessage] = useState('')
  const [format, setFormat] = useState<'wav' | 'mp3' | 'flac'>('wav')
  const abort = useRef<AbortController | undefined>(undefined),
    worker = useRef(new AudioWorkerClient()),
    studio = useRef(new StudioClient())
  useEffect(
    () => () => {
      abort.current?.abort()
      worker.current.dispose()
      studio.current.cancel()
    },
    []
  )
  const chain = ops.filter(
    (o) => !['cut', 'paste', 'delete', 'crop', 'insertSilence', 'repair'].includes(o.type)
  )
  async function start() {
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setMessage('')
    const update = (i: number, state: string, fraction: number) =>
      setRows((r) => r.map((v, j) => (j === i ? { ...v, state, fraction } : v)))
    for (let i = 0; i < rows.length; i++) {
      if (controller.signal.aborted) break
      try {
        update(i, 'Decoding', 0)
        let { audio } = await decodeAudio(rows[i].file, {
          signal: controller.signal,
          onProgress: (p) => update(i, 'Decoding', p),
          maxChannels: 32,
          approveLargeAudio: async bytes => window.confirm('This recording needs ' + (bytes / 1024 ** 3).toFixed(1) + ' GB of PCM memory plus editing space. Continue?'),
        })
        if (mode === 'automatic' && audio.channels.length > 2) {
          audio = await studio.current.request('chain', { audio, ops: [{ type: 'autoRestore', start: 0, end: audio.channels[0].length, preset, intensity: 1 }] }, (p, s) => update(i, s, p))
        } else if (mode === 'automatic') {
          const analyzed = await worker.current.analyze(audio, (p) =>
            update(i, p.stage, p.fraction)
          )
          audio = (
            await worker.current.restore(buildSettings(preset, analyzed.report), (p) =>
              update(i, p.stage, p.fraction)
            )
          ).audio
        } else
          audio = await studio.current.request('chain', { audio, ops: chain }, (p, s) =>
            update(i, s, p)
          )
        const blob = await exportAudio(
          audio,
          {
            format,
            sampleRate:
              format === 'mp3' && ![32000, 44100, 48000].includes(audio.sampleRate)
                ? 44100
                : audio.sampleRate,
            depth: 24,
            bitrate: 192,
            vbr: false,
            mono: false,
          },
          (p, s) => update(i, s, p),
          controller.signal
        )
        const name = `${String(i + 1).padStart(2, '0')}-${rows[i].file.name.replace(
          /\.[^.]+$/,
          ''
        )}-restored.${format}`
        if (directory) {
          const w = await (await directory.getFileHandle(name, { create: true })).createWritable()
          try {
            if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError')
            await w.write(blob)
            await w.close()
          } catch (e) {
            await w.abort()
            throw e
          }
        } else {
          // Directory-less browsers use sequential downloads, without repeatedly opening pickers.
          const url = URL.createObjectURL(blob),
            a = document.createElement('a')
          a.href = url
          a.download = name
          a.click()
          setTimeout(() => URL.revokeObjectURL(url), 60000)
        }
        update(i, 'Saved', 1)
      } catch (e) {
        update(
          i,
          controller.signal.aborted ? 'Cancelled' : `Error: ${e instanceof Error ? e.message : e}`,
          0
        )
        if (controller.signal.aborted) break
      }
    }
    setBusy(false)
    setMessage(
      controller.signal.aborted
        ? 'Batch cancelled. Completed files remain saved.'
        : 'Batch finished. Check the per-file results.'
    )
  }
  const picker = (
    globalThis as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }
  ).showDirectoryPicker
  return (
    <ClassicDialog
      title="Batch Processing"
      onClose={() => {
        abort.current?.abort()
        worker.current.cancel()
        studio.current.cancel()
        onClose()
      }}
      wide
    >
      <div className="batch-settings">
        <label>
          Add recordings{' '}
          <input
            type="file"
            accept="audio/*,.wav,.flac,.mp3,.m4a,.ogg"
            multiple
            disabled={busy}
            onChange={(e) =>
              setRows(
                [...(e.target.files ?? [])].map((file) => ({ file, state: 'Queued', fraction: 0 }))
              )
            }
          />
        </label>
        <label>
          Processing{' '}
          <select value={mode} disabled={busy} onChange={(e) => setMode(e.target.value)}>
            <option value="automatic">Automatic Restoration</option>
            <option value="chain" disabled={!chain.length}>
              Current effect chain ({chain.length} effects)
            </option>
          </select>
        </label>
        {mode === 'automatic' && (
          <label>
            Preset{' '}
            <select
              value={preset}
              disabled={busy}
              onChange={(e) => setPreset(e.target.value as Preset)}
            >
              {['gentle', 'balanced', 'strong'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Output{' '}
          <select
            value={format}
            disabled={busy}
            onChange={(e) => setFormat(e.target.value as typeof format)}
          >
            {['wav', 'mp3', 'flac'].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        {picker && (
          <ClassicButton
            disabled={busy}
            onClick={() => {
              void picker()
                .then(setDirectory)
                .catch((e) => {
                  if (e.name !== 'AbortError') setMessage(String(e))
                })
            }}
          >
            {directory ? `Folder: ${directory.name}` : 'Choose output folder…'}
          </ClassicButton>
        )}
      </div>
      <p>
        Multichannel WAV/FLAC retain channel order (FLAC supports at most 8). MP3 mixes to stereo. Layout-changing converter operations are omitted from batch chains.
        Each file is processed sequentially. Without a folder, allow multiple downloads in your
        browser. The effect chain uses full-file ranges and omits cuts, crops, silence, pasted
        audio and short-selection repairs. Noiseprints require the same sample rate.
      </p>
      <div className="batch-list">
        {rows.map((r, i) => (
          <div key={i}>
            <b>{r.file.name}</b>
            <ProgressBar value={r.fraction} label={r.state} />
          </div>
        ))}
      </div>
      <p role="status">{message}</p>
      <div className="dialog-footer">
        <ClassicButton disabled={busy || !rows.length} onClick={() => void start()}>
          Start batch
        </ClassicButton>
        <ClassicButton
          onClick={() => {
            if (busy) {
              abort.current?.abort()
              worker.current.cancel()
              studio.current.cancel()
            } else onClose()
          }}
        >
          {busy ? 'Cancel batch' : 'Close'}
        </ClassicButton>
      </div>
    </ClassicDialog>
  )
}
