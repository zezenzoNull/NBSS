import { useEffect, useRef, useState } from 'react'
import { Button, Card, Notice, ProgressBar, formatBytes } from '../../../components/ui'
import { saveBlob } from '../../../lib/saveFile'
import { exportAudio } from '../io/export'
import type { ExportOptions } from '../io/export'
import type { AudioData } from '../dsp/types'
const field = 'min-h-10 w-full rounded-lg border border-border bg-surface-2 px-3 text-text'
export function ExportPanel({ audio, name, mono }: { audio: AudioData; name: string; mono: boolean }) {
  const [options, setOptions] = useState<ExportOptions>({ format: 'wav', sampleRate: audio.sampleRate, depth: 24, bitrate: 256, vbr: false, mono: audio.channels.length === 1 })
  const [filename, setFilename] = useState(`${name.replace(/\.[^.]+$/, '')} (restored)`), [progress, setProgress] = useState<{ fraction: number; stage: string } | null>(null), [blob, setBlob] = useState<Blob | null>(null), [error, setError] = useState(''), [success, setSuccess] = useState(''), [saving, setSaving] = useState(false)
  const controller = useRef<AbortController | null>(null), version = useRef(0)
  useEffect(() => { version.current++; controller.current?.abort(); setBlob(null); setProgress(null); setSuccess('') }, [audio, options])
  useEffect(() => () => { controller.current?.abort() }, [])
  const update = (patch: Partial<ExportOptions>) => setOptions(s => ({ ...s, ...patch }))
  const changeFormat = (format: ExportOptions['format']) => update({ format, depth: options.depth === 32 ? 24 : options.depth, sampleRate: format === 'mp3' && ![32000, 44100, 48000].includes(options.sampleRate) ? (audio.sampleRate > 44100 ? 48000 : 44100) : options.sampleRate })
  const encode = async () => {
    const id = ++version.current, abort = new AbortController(); controller.current?.abort(); controller.current = abort; setError(''); setSuccess(''); setBlob(null); setProgress({ fraction: 0, stage: 'Preparing export' })
    try { const output = await exportAudio(audio, options, (fraction, stage) => { if (version.current === id) setProgress({ fraction, stage }) }, abort.signal); if (version.current === id) setBlob(output) }
    catch (e) { if (version.current === id && (e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : 'Export failed.') }
    finally { if (version.current === id) setProgress(null) }
  }
  const save = async () => {
    if (!blob) return; setSaving(true); setError('')
    const safeName = filename.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').trim() || `${name} (restored)`
    try { const saved = await saveBlob(blob, { suggestedName: `${safeName}.${options.format}`, mimeType: blob.type, accept: { [blob.type]: [`.${options.format}`] } }); if (saved.method !== 'cancelled') setSuccess(saved.method === 'native' ? `Saved to ${saved.location}.` : saved.method === 'picker' ? 'Saved to the location you selected.' : 'Download started. Check your device’s Downloads folder.') }
    catch (e) { setError(e instanceof Error ? e.message : 'Saving failed.') } finally { setSaving(false) }
  }
  return <Card className="space-y-4"><h2 className="text-lg font-semibold">Export restoration</h2><div className="grid grid-cols-2 gap-3">
    <label className="space-y-1 text-sm">Format<select aria-label="Format" className={field} value={options.format} onChange={e => changeFormat(e.target.value as ExportOptions['format'])}><option value="wav">WAV</option><option value="mp3">MP3</option><option value="flac">FLAC</option></select></label>
    <label className="space-y-1 text-sm">Sample rate<select aria-label="Sample rate" className={field} value={options.sampleRate} onChange={e => update({ sampleRate: Number(e.target.value) })}><option value={audio.sampleRate} disabled={options.format === 'mp3' && ![32000, 44100, 48000].includes(audio.sampleRate)}>Original · {audio.sampleRate} Hz</option>{[44100, 48000].filter(r => r !== audio.sampleRate).map(r => <option key={r} value={r}>{r} Hz</option>)}</select></label>
    {options.format === 'mp3' ? <><label className="space-y-1 text-sm">Encoding<select aria-label="Encoding" className={field} value={options.vbr === false ? 'cbr' : options.vbr} onChange={e => update({ vbr: e.target.value === 'cbr' ? false : Number(e.target.value) as 0 | 1 | 2 })}><option value="cbr">Constant bitrate</option><option value="0">VBR V0</option><option value="1">VBR V1</option><option value="2">VBR V2</option></select></label>{options.vbr === false && <label className="space-y-1 text-sm">Bitrate<select aria-label="Bitrate" className={field} value={options.bitrate} onChange={e => update({ bitrate: Number(e.target.value) })}>{[128, 160, 192, 256, 320].map(r => <option key={r} value={r}>{r} kbps</option>)}</select></label>}</> : <label className="space-y-1 text-sm">Bit depth<select aria-label="Bit depth" className={field} value={options.depth} onChange={e => update({ depth: Number(e.target.value) as 16 | 24 | 32 })}><option value="16">16-bit {options.format === 'wav' ? '(dithered)' : ''}</option><option value="24">24-bit</option>{options.format === 'wav' && <option value="32">32-bit float</option>}</select></label>}
    <label className="space-y-1 text-sm">Channels<select aria-label="Channels" className={field} value={options.mono ? 'mono' : 'keep'} onChange={e => update({ mono: e.target.value === 'mono' })}><option value="keep">Keep {audio.channels.length === 1 ? 'mono' : mono ? 'dual mono' : 'stereo'}</option><option value="mono">Mono file</option></select></label>
  </div>
    <ul className="space-y-1 text-xs text-muted">
      <li><strong>Format:</strong> WAV = best quality, large file (good for keeping or editing). FLAC = same quality as WAV but about half the size. MP3 = small file for phones, WhatsApp and email (slight quality loss).</li>
      <li><strong>Sample rate:</strong> leave on “Original” — changing it does not improve old recordings.</li>
      {options.format === 'mp3'
        ? <li><strong>Encoding / bitrate:</strong> higher numbers = better quality and bigger file. 320 kbps or VBR V0 sound best; 192 kbps is fine for phones.</li>
        : <li><strong>Bit depth:</strong> 16-bit is CD quality and plays everywhere; 24-bit keeps extra detail for further editing.</li>}
      <li><strong>Channels:</strong> “Mono file” saves space for old mono songs; keep stereo if the original had real left/right sound.</li>
      <li><strong>Not sure?</strong> Choose MP3 · 320 kbps to share, or WAV · 16-bit to keep.</li>
    </ul>
    <label className="block space-y-1 text-sm">Filename<div className="flex items-center gap-2"><input aria-label="Filename" className={field} value={filename} onChange={e => { setFilename(e.target.value); setSuccess('') }} /><span className="text-muted">.{options.format}</span></div></label>
    {options.sampleRate > audio.sampleRate && <Notice>Upsampling changes the sample rate. It does not recover missing detail or improve the original recording’s resolution.</Notice>}
    {options.format === 'mp3' && ![32000, 44100, 48000].includes(audio.sampleRate) && <Notice>MP3 at this bitrate uses 32, 44.1 or 48 kHz. Choose WAV or FLAC to retain this recording’s native rate.</Notice>}
    {progress && <><ProgressBar value={progress.fraction} label={progress.stage} /><Button onClick={() => { version.current++; controller.current?.abort(); setProgress(null) }}>Cancel export</Button></>}
    <div className="flex flex-wrap gap-2"><Button variant="primary" onClick={() => void encode()} disabled={!!progress || saving}>{blob ? 'Prepare again' : 'Prepare export'}</Button>{blob && <Button onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : `Save file · ${formatBytes(blob.size)}`}</Button>}</div>
    <p className="text-xs text-muted">Prepare locally, then choose where to save. MP3/FLAC load the on-device encoder on first use.</p>
    {error && <Notice tone="error">{error}</Notice>}{success && <Notice tone="success">{success}</Notice>}
  </Card>
}
