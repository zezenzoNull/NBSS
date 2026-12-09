import { useRef, useState, useEffect } from 'react'
import { exportAudio, type ExportOptions } from '../audio/io/export'
import type { AudioData } from '../audio/dsp/types'
import { saveBlob } from '../../lib/saveFile'
import { formatBytes, ProgressBar } from '../../components/ui'
import { audioSlice, type SampleRange, type SourceRef } from './project'
import ClassicDialog, { ClassicButton } from './ClassicDialog'

export default function ExportDialog({
  audio,
  name,
  selection,
  source,
  peak,
  onClose,
}: {
  audio: AudioData
  name: string
  selection: SampleRange
  source: SourceRef
  peak: number
  onClose: () => void
}) {
  const extension = source.fileName.split('.').at(-1)?.toLowerCase()
  const format = extension === 'mp3' || extension === 'flac' ? extension : 'wav'
  const [options, setOptions] = useState<ExportOptions>({
    format,
    sampleRate: format === 'mp3' && ![32000, 44100, 48000].includes(audio.sampleRate) ? 44100 : audio.sampleRate,
    depth: source.bitDepth === 16 ? 16 : source.bitDepth === 24 || format === 'flac' ? 24 : 32,
    dither: true,
    bitrate: 192,
    vbr: false,
    mono: false,
  })
  const [range, setRange] = useState(false),
    [result, setResult] = useState<Blob>(),
    [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0),
    [message, setMessage] = useState(''),
    [filename, setFilename] = useState(name.replace(/\.[^.]+$/, '') + '-restored')
  const abort = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => abort.current?.abort(), [])
  const change = (p: Partial<ExportOptions>) => {
    setOptions((s) => ({ ...s, ...p }))
    setResult(undefined)
    setMessage('')
  }
  async function prepare() {
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setResult(undefined)
    setProgress(0)
    try {
      const source = range ? audioSlice(audio, selection.start, selection.end) : audio
      setResult(
        await exportAudio(
          source,
          options,
          (p, s) => {
            setProgress(p)
            setMessage(s)
          },
          controller.signal
        )
      )
      setMessage('Render complete. Save the file below.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ClassicDialog
      title="Render As"
      onClose={() => {
        abort.current?.abort()
        onClose()
      }}
    >
      <div className="process-dialog">
        <div className="process-settings">
          {audio.channels.length > 2 && <p role="note">{options.format === 'mp3' ? 'MP3 will mix all channels to stereo for this export. The document keeps every channel.' : options.format === 'flac' && audio.channels.length > 8 ? 'FLAC supports up to 8 channels. Use WAV to keep every channel.' : `Output keeps all ${audio.channels.length} channels unless Mix to mono is selected.`}</p>}
          <fieldset disabled={busy}>
            <legend>Output file</legend>
            <label className="parameter">
              File name <input value={filename} onChange={(e) => setFilename(e.target.value)} />
            </label>
            <label className="parameter">
              Format{' '}
              <select
                aria-label="Export format"
                value={options.format}
                onChange={(e) => {
                  const format = e.target.value as ExportOptions['format']
                  change({
                    format,
                    ...(format === 'flac' && options.depth === 32 ? { depth: 24 } : {}),
                    ...(format === 'mp3' && ![32000, 44100, 48000].includes(options.sampleRate)
                      ? { sampleRate: 44100 }
                      : {}),
                  })
                }}
              >
                <option value="wav">WAV</option>
                <option value="mp3">MP3</option>
                <option value="flac" disabled={audio.channels.length > 8}>FLAC</option>
              </select>
            </label>
            <label className="parameter">
              Sample rate{' '}
              <select
                aria-label="Sample rate"
                value={options.sampleRate}
                onChange={(e) => change({ sampleRate: +e.target.value })}
              >
                {[...new Set([audio.sampleRate, 22050, 32000, 44100, 48000, 96000])]
                  .sort((a, b) => a - b)
                  .map((r) => (
                    <option
                      value={r}
                      key={r}
                      disabled={options.format === 'mp3' && ![32000, 44100, 48000].includes(r)}
                    >
                      {r.toLocaleString()} Hz
                    </option>
                  ))}
              </select>
            </label>
            {options.format !== 'mp3' && (
              <label className="parameter">
                Bit depth{' '}
                <select
                  aria-label="Bit depth"
                  value={options.depth}
                  onChange={(e) => change({ depth: +e.target.value as 16 | 24 | 32 })}
                >
                  <option value="16">16 bit</option>
                  <option value="24">24 bit</option>
                  {options.format === 'wav' && <option value="32">32 bit float</option>}
                </select>
              </label>
            )}
            {options.format === 'mp3' && (
              <>
                <label className="parameter">
                  Bitrate{' '}
                  <select
                    value={options.bitrate}
                    onChange={(e) => change({ bitrate: +e.target.value })}
                  >
                    {[128, 160, 192, 256, 320].map((b) => (
                      <option key={b} value={b}>
                        {b} kb/s
                      </option>
                    ))}
                  </select>
                </label>
                <label className="parameter">
                  Encoding{' '}
                  <select
                    value={String(options.vbr)}
                    onChange={(e) =>
                      change({
                        vbr: e.target.value === 'false' ? false : (+e.target.value as 0 | 1 | 2),
                      })
                    }
                  >
                    <option value="false">Constant bitrate</option>
                    {[0, 1, 2].map((v) => (
                      <option key={v} value={v}>
                        V{v}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {options.format !== 'mp3' && options.depth === 16 && <label><input type="checkbox" checked={options.dither !== false} onChange={(e) => change({ dither: e.target.checked })} />TPDF dither for 16-bit output</label>}
            <label>
              <input
                type="checkbox"
                checked={options.mono}
                onChange={(e) => change({ mono: e.target.checked })}
              />{' '}
              Mix to mono
            </label>
            <br />
            <label>
              <input
                type="checkbox"
                checked={range}
                disabled={selection.end <= selection.start}
                onChange={(e) => {
                  setRange(e.target.checked)
                  setResult(undefined)
                }}
              />{' '}
              Export selection only
            </label>
          </fieldset>
          <p>
            Sample-rate conversion uses bandlimited sinc filtering. MP3 / FLAC use the local FFmpeg
            encoder.
          </p>
          {options.format !== 'mp3' && options.depth !== 32 && peak >= 1 && <p role="alert">This audio reaches or exceeds full scale. Integer export clips samples above 0 dBFS. Lower the volume, use Limiter explicitly, or choose 32-bit float WAV.</p>}
          {busy && <ProgressBar value={progress} label={message} />}
          {!busy && <p role="status">{message}</p>}
          {result && <p>{formatBytes(result.size)} ready.</p>}
        </div>
        <div className="dialog-buttons">
          <ClassicButton disabled={busy} onClick={() => void prepare()}>
            Render
          </ClassicButton>
          <ClassicButton
            disabled={!result || busy || !filename.trim()}
            onClick={() => {
              void saveBlob(result!, {
                suggestedName: `${filename.replace(/[\\/:*?"<>|]/g, '_')}.${options.format}`,
                mimeType: result!.type,
                accept: { [result!.type]: [`.${options.format}`] },
              })
                .then((r) =>
                  setMessage(
                    r.method === 'cancelled'
                      ? 'Save cancelled. Rendered file is still ready.'
                      : 'File saved.'
                  )
                )
                .catch((e) => setMessage(String(e)))
            }}
          >
            Save file
          </ClassicButton>
          <ClassicButton
            onClick={() => {
              if (busy) abort.current?.abort()
              else onClose()
            }}
          >
            {busy ? 'Cancel render' : 'Close'}
          </ClassicButton>
        </div>
      </div>
    </ClassicDialog>
  )
}
