import { useEffect, useRef, useState } from 'react'
import type { LoudnessPoint, statistics } from '../audio/dsp/studioTools'
import type { StudioClient } from './client'
import type { StudioPlayback } from './playback'
import type { SampleRange } from './project'
import ClassicDialog, { ClassicButton } from './ClassicDialog'

const level = (n: number) => Number.isFinite(n) ? n.toFixed(1) : '−∞'
export default function Measurements({ kind, client, playback, range, revision, onClose }: {
  kind: 'loudness' | 'statistics'; client: StudioClient; playback: StudioPlayback
  range: SampleRange; revision: unknown; onClose: () => void
}) {
  const [stats, setStats] = useState<ReturnType<typeof statistics>>()
  const [trace, setTrace] = useState<LoudnessPoint[]>([])
  const [error, setError] = useState('')
  const [help, setHelp] = useState(false)
  const [loading, setLoading] = useState(true)
  const values = useRef<HTMLOutputElement[]>([])
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    const request = kind === 'loudness' ? client.request('loudness', {}) : client.request('statistics', range)
    void request.then((result) => {
      if (!active) return
      if (kind === 'loudness') setTrace(result as LoudnessPoint[])
      else setStats(result as ReturnType<typeof statistics>)
    }).catch((e) => { if (active) setError(String(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [kind, client, revision, range.start, range.end])
  useEffect(() => {
    if (kind !== 'loudness') return
    const timer = setInterval(() => {
      const pos = playback.position
      let lo = 0, hi = trace.length - 1
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (trace[mid].time <= pos) lo = mid; else hi = mid - 1 }
      const point = trace[lo]
      const numbers = point && pos >= point.time ? [point.momentary, point.shortTerm, point.integrated, point.truePeak] : [-Infinity, -Infinity, -Infinity, -Infinity]
      numbers.forEach((n, i) => { if (values.current[i]) values.current[i].textContent = level(n) })
    }, 100)
    return () => clearInterval(timer)
  }, [kind, playback, trace])
  return <ClassicDialog title={kind === 'loudness' ? 'Loudness Meters' : 'Statistics'} modeless onClose={onClose}>
    {loading && <p role="status">Measuring audio…</p>}
    {error && <p role="alert">{error}</p>}
    {kind === 'loudness' ? <>
      <div className="loudness-grid">{['Momentary · LUFS', 'Short-term · LUFS', 'Integrated · LUFS', 'True peak · dBTP'].map((label, i) => <label key={label}>{label}<output className="lcd" ref={(e) => { if (e) values.current[i] = e }}>−∞</output></label>)}</div>
      <p>EBU R128 / BS.1770 · Document to playhead</p>
      {help && <p>Live readings follow the playhead: 400 ms momentary, 3 s short-term and gated integrated loudness from the file start. Seeking or looping reads that document position. True peak uses four-phase FIR interpolation; this is not a certified meter.</p>}
    </> : stats && <table className="statistics-table"><thead><tr><th>Measurement</th>{stats.map((_, i) => <th key={i}>{stats.length === 1 ? 'Mono' : stats.length > 2 ? 'Ch ' + (i + 1) : i === 0 ? 'Left' : 'Right'}</th>)}</tr></thead><tbody>
      {(['Peak (dBFS)', 'RMS (dBFS)', 'DC offset (%)', 'Clipped samples', 'Zero crossings'] as const).map((name, row) => <tr key={name}><th>{name}</th>{stats.map((s, i) => <td key={i}>{[level(20 * Math.log10(s.peak)), level(20 * Math.log10(s.rms)), (s.dc * 100).toFixed(4), s.clipped.toLocaleString(), s.zeroCrossings.toLocaleString()][row]}</td>)}</tr>)}
    </tbody></table>}
    {kind === 'statistics' && help && <p>Values describe the current selection, or the whole file. Clipped samples count full-scale samples; Find Clipping also detects flat peaks below full scale.</p>}
    <div className="dialog-footer"><ClassicButton onClick={() => setHelp((v) => !v)}>Help</ClassicButton><ClassicButton onClick={onClose}>Close</ClassicButton></div>
  </ClassicDialog>
}
