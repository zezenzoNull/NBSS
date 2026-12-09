import { unlockAudio } from '../../../lib/audioUnlock'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AnalyzedAudio, RestoredAudio } from '../workerClient'
export type ComparisonSide = 'original' | 'restored'
interface Session { context: AudioContext; buffers: AudioBuffer[]; gains: GainNode[]; sources: AudioBufferSourceNode[]; start: number; offset: number; playing: boolean }
export function useABPlayer(original: AnalyzedAudio, restored: RestoredAudio) {
  const session = useRef<Session | null>(null), sideRef = useRef<ComparisonSide>('restored'), matchRef = useRef(true), loopRef = useRef(false), positionRef = useRef(0), starting = useRef(false)
  const [side, setSide] = useState<ComparisonSide>('restored'), [matched, setMatched] = useState(true), [loop, setLoop] = useState(false), [playing, setPlaying] = useState(false), [position, setPosition] = useState(0), [error, setError] = useState('')
  const duration = restored.audio.channels[0].length / restored.audio.sampleRate
  const stopSources = useCallback(() => { const s = session.current; if (!s) return; for (const source of s.sources) { source.onended = null; try { source.stop() } catch { /* already stopped */ }; source.disconnect() }; s.sources = []; s.playing = false; setPlaying(false) }, [])
  const currentPosition = useCallback(() => { const s = session.current; if (!s?.playing) return positionRef.current; const p = s.offset + s.context.currentTime - s.start; return loopRef.current ? p % duration : Math.min(duration, p) }, [duration])
  const applyGains = useCallback(() => {
    const s = session.current; if (!s) return
    const levels = [original.report.integratedLufs, restored.integratedLufs], finite = levels.filter(Number.isFinite), target = finite.length ? Math.min(...finite) : 0
    s.gains.forEach((gain, i) => { const match = matchRef.current && Number.isFinite(levels[i]) ? Math.min(1, 10 ** ((target - levels[i]) / 20)) : 1, desired = (sideRef.current === 'original' ? i === 0 : i === 1) ? match : 0; gain.gain.cancelScheduledValues(s.context.currentTime); gain.gain.setValueAtTime(gain.gain.value, s.context.currentTime); gain.gain.linearRampToValueAtTime(desired, s.context.currentTime + 0.03) })
  }, [original.report.integratedLufs, restored.integratedLufs])
  const ensureSession = useCallback(async () => {
    if (session.current) { await session.current.context.resume(); return session.current }
    const context = new AudioContext(), s: Session = { context, buffers: [], gains: [], sources: [], start: 0, offset: 0, playing: false }
    session.current = s
    try {
      for (const a of [original.audio, restored.audio]) {
        const buffer = context.createBuffer(a.channels.length, a.channels[0].length, a.sampleRate)
        for (let c = 0; c < a.channels.length; c++) buffer.copyToChannel(a.channels[c] as Float32Array<ArrayBuffer>, c)
        const gain = context.createGain(); gain.gain.value = 0; gain.connect(context.destination); s.buffers.push(buffer); s.gains.push(gain)
        // Yield between large channel-buffer groups on mobile devices.
        await new Promise(resolve => setTimeout(resolve, 0))
      }
      if (session.current !== s) { await context.close(); throw new Error('The recording changed. Press Play again.') }
      await context.resume(); return s
    } catch (e) { if (session.current === s) session.current = null; if (context.state !== 'closed') await context.close(); throw e }
  }, [original.audio, restored.audio])
  const startAt = useCallback(async (at: number) => {
    if (starting.current) return
    unlockAudio(session.current?.context) // inside the tap, before any await (iPhone)
    starting.current = true
    try {
      setError(''); const s = await ensureSession(); stopSources(); const offset = Math.max(0, Math.min(duration - 0.001, at >= duration ? 0 : at)), start = s.context.currentTime + 0.025
      positionRef.current = offset; setPosition(offset); s.offset = offset; s.start = start
      s.sources = s.buffers.map((buffer, i) => { const source = s.context.createBufferSource(); source.buffer = buffer; source.connect(s.gains[i]); source.loop = loopRef.current; const trim = i === 0 ? restored.trimStartSec : 0; source.loopStart = trim; source.loopEnd = trim + duration; source.start(start, offset + trim); return source })
      s.sources[1].onended = () => { if (!loopRef.current && session.current === s) { positionRef.current = duration; setPosition(duration); stopSources() } }
      s.playing = true; setPlaying(true); applyGains()
    } catch (e) { setError(e instanceof Error ? e.message : 'Audio playback failed.') }
    finally { starting.current = false }
  }, [ensureSession, stopSources, duration, restored.trimStartSec, applyGains])
  const toggle = useCallback(() => { if (session.current?.playing) { const p = currentPosition(); positionRef.current = p; setPosition(p); stopSources() } else void startAt(positionRef.current) }, [currentPosition, stopSources, startAt])
  const seek = useCallback((p: number) => { const at = Math.max(0, Math.min(duration, p)); if (session.current?.playing) void startAt(at); else { positionRef.current = at; setPosition(at) } }, [duration, startAt])
  const switchSide = useCallback((next: ComparisonSide) => { sideRef.current = next; setSide(next); applyGains() }, [applyGains])
  const toggleMatch = () => { matchRef.current = !matchRef.current; setMatched(matchRef.current); applyGains() }
  const toggleLoop = () => { loopRef.current = !loopRef.current; setLoop(loopRef.current); session.current?.sources.forEach(s => { s.loop = loopRef.current }) }
  useEffect(() => { let frame = 0; const tick = () => { if (session.current?.playing) { const p = currentPosition(); positionRef.current = p; setPosition(p) }; frame = requestAnimationFrame(tick) }; frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame) }, [currentPosition])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const target = e.target as HTMLElement; if (e.altKey || e.ctrlKey || e.metaKey || target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return; if (e.code === 'Space' && target.tagName !== 'BUTTON') { e.preventDefault(); toggle() }; if (e.key.toLowerCase() === 'a') switchSide('original'); if (e.key.toLowerCase() === 'b') switchSide('restored') }
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [toggle, switchSide])
  useEffect(() => { setPlaying(false); positionRef.current = Math.min(positionRef.current, duration); setPosition(positionRef.current); return () => { const s = session.current; session.current = null; if (s) { for (const source of s.sources) { source.onended = null; try { source.stop() } catch { /* already stopped */ } }; void s.context.close() } } }, [original.audio, restored.audio, duration])
  return { duration, position, playing, side, matched, loop, error, toggle, seek, switchSide, toggleMatch, toggleLoop }
}
