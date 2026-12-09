import { useEffect, useRef, useState } from 'react'
import type { AudioData } from '../audio/dsp/types'
import { exportAudio } from '../audio/io/export'
import { ProgressBar } from '../../components/ui'
import { saveBlob } from '../../lib/saveFile'
import type { EditOp } from './project'
import ClassicDialog, { ClassicButton } from './ClassicDialog'

export default function ChannelConverter({ audio, name, onCommit, onClose }: {
  audio: AudioData; name: string; onCommit: (op: EditOp) => void; onClose: () => void
}) {
  const [indices, setIndices] = useState(audio.channels.map((_, c) => c))
  const [files, setFiles] = useState<{ blob: Blob; name: string }[]>([])
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(0), [message, setMessage] = useState('')
  const abort = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => abort.current?.abort(), [])
  const convert = (action: 'extract' | 'mixStereo' | 'mixMono') => onCommit({ type: 'channelOp', start: 0, end: audio.channels[0].length, action, indices, value: 0 })
  async function split() {
    const controller = new AbortController(); abort.current = controller
    setBusy(true); setFiles([]); setMessage('')
    try {
      const output = []
      for (let i = 0; i < indices.length; i++) {
        const c = indices[i]
        const blob = await exportAudio({ sampleRate: audio.sampleRate, channels: [audio.channels[c]] },
          { format: 'wav', depth: 32, sampleRate: audio.sampleRate, mono: false, bitrate: 192, vbr: false },
          p => setProgress((i + p) / indices.length), controller.signal)
        output.push({ blob, name: `${name.replace(/\.[^.]+$/, '')}-ch-${c + 1}.wav` })
      }
      setFiles(output); setMessage('Channels rendered. Save each WAV below.')
    } catch (e) { setMessage(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  return <ClassicDialog title="Channel Converter" onClose={() => { abort.current?.abort(); onClose() }}>
    <p>{audio.channels.length} channels. Choose channels to extract or split; mixes use all channels.</p>
    <fieldset disabled={busy}><legend>Channels (file order)</legend><div className="channel-picker">
      {audio.channels.map((_, c) => <label key={c}><input type="checkbox" checked={indices.includes(c)} onChange={e => setIndices(e.target.checked ? [...indices, c].sort((a,b) => a-b) : indices.filter(i => i !== c))} />Ch {c + 1}</label>)}
    </div></fieldset>
    <p>Mix to stereo averages odd channels to the left and even channels to the right. Mixes reduce gain if needed to avoid clipping. The original is available through Undo.</p>
    {busy && <ProgressBar value={progress} label="Rendering channel WAVs" />}
    <p role="status">{message}</p>
    {files.map(f => <ClassicButton key={f.name} onClick={() => { void saveBlob(f.blob, { suggestedName: f.name, mimeType: 'audio/wav' }).catch(e => setMessage(String(e))) }}>Save {f.name}</ClassicButton>)}
    <div className="dialog-footer">
      <ClassicButton disabled={busy || !indices.length} onClick={() => convert('extract')}>Extract channels</ClassicButton>
      <ClassicButton disabled={busy} onClick={() => convert('mixStereo')}>Mix to stereo</ClassicButton>
      <ClassicButton disabled={busy} onClick={() => convert('mixMono')}>Mix to mono</ClassicButton>
      <ClassicButton disabled={busy || !indices.length} onClick={() => void split()}>Split to separate files</ClassicButton>
      <ClassicButton onClick={() => busy ? abort.current?.abort() : onClose()}>{busy ? 'Cancel' : 'Close'}</ClassicButton>
    </div>
  </ClassicDialog>
}
