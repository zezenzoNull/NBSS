import { useEffect, useRef, useState } from 'react'
import type { AudioData } from '../audio/dsp/types'
import { exportAudio } from '../audio/io/export'
import { ProgressBar } from '../../components/ui'
import { audioSlice, type Annotation, type SampleRange } from './project'
import { timeLabel } from './Scopes'
import ClassicDialog, { ClassicButton } from './ClassicDialog'

export default function Regions({ items, audio, onChange, onSelect, onClose }: {
  items: Annotation[]; audio: AudioData; onChange: (items: Annotation[]) => void
  onSelect: (range: SampleRange) => void; onClose: () => void
}) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [help, setHelp] = useState(false)
  const [progress, setProgress] = useState(0)
  const abort = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => abort.current?.abort(), [])
  async function extract() {
    const regions = items.filter((a) => a.end > a.start)
    const controller = new AbortController(); abort.current = controller
    setBusy(true); setProgress(0)
    try {
      for (let i = 0; i < regions.length; i++) {
        const r = regions[i]
        setMessage(`Rendering ${i + 1} of ${regions.length}: ${r.name}`)
        const blob = await exportAudio(audioSlice(audio, r.start, r.end), { format: 'wav', sampleRate: audio.sampleRate, depth: 32, mono: false, bitrate: 192, vbr: false }, (p) => setProgress((i + p) / regions.length), controller.signal)
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError')
        // Separate downloads do not require a fresh native picker activation for every region.
        const url = URL.createObjectURL(blob), link = document.createElement('a')
        link.href = url; link.download = `${String(i + 1).padStart(2, '0')}-${r.name.replace(/[\\/:*?"<>|]/g, '_')}.wav`
        document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }
      setMessage(`${regions.length} region downloads offered. Allow multiple downloads if your browser asks.`)
    } catch (e) { setMessage(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  return <ClassicDialog title="Regions List" modeless onClose={onClose}>
    <div className="regions-list">{items.length ? items.map((a) => <div key={a.id} className="region-row">
      <input aria-label={`Name of ${a.name}`} defaultValue={a.name} disabled={busy} onBlur={(e) => { const name = e.target.value.trim(); if (name) onChange(items.map((r) => r.id === a.id ? { ...r, name } : r)) }} />
      <span>{timeLabel(a.start / audio.sampleRate)}{a.end > a.start ? ` – ${timeLabel(a.end / audio.sampleRate)}` : ' · Marker'}</span>
      <ClassicButton disabled={busy} onClick={() => onSelect(a)}>Select</ClassicButton>
      <ClassicButton disabled={busy} onClick={() => onChange(items.filter((r) => r.id !== a.id))}>Delete</ClassicButton>
    </div>) : <p>No markers or regions. Use Insert &gt; Marker or Region from selection.</p>}</div>
    {busy && <ProgressBar value={progress} label={message} />}{message && !busy && <p role="status">{message}</p>}
    {help && <p>Markers mark a point; regions mark a range. Select recalls a range. Rename or delete entries here. Extract regions downloads each non-empty region as a separate 32-bit float WAV at the document rate.</p>}
    <div className="dialog-footer"><ClassicButton disabled={busy || !items.some((a) => a.end > a.start)} onClick={() => void extract()}>Extract regions</ClassicButton><ClassicButton onClick={() => setHelp((v) => !v)}>Help</ClassicButton><ClassicButton onClick={() => busy ? abort.current?.abort() : onClose()}>{busy ? 'Cancel' : 'Close'}</ClassicButton></div>
  </ClassicDialog>
}
