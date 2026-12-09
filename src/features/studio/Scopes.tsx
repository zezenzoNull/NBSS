import { useEffect, useRef } from 'react'
import type { StudioPlayback } from './playback'
export function timeLabel(seconds: number) {
  const ms = Math.round(Math.max(0, seconds) * 1000),
    s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(
    Math.floor(s / 60) % 60
  ).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`
}
export default function Scopes({
  playback,
  spectrum,
  rate,
  meters,
  analyser,
  time,
  cursor,
}: {
  playback: StudioPlayback
  spectrum?: Float32Array
  rate: number
  meters: boolean
  analyser: boolean
  time: boolean
  cursor: number
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    meterCanvas = useRef<HTMLCanvasElement>(null),
    digits = useRef<HTMLOutputElement>(null)
  const count = playback.channelCount, multi = count > 2
  const meterWidth = multi ? Math.max(100, count * 12 + 26) : 76
  const barWidth = multi ? 8 : 18, barStep = multi ? 12 : 24
  const hold = useRef<number[]>(Array.from({ length: 32 }, () => 0)),
    clipped = useRef(false)
  useEffect(() => {
    let frame = 0
    const values = new Float32Array(1024),
      frequency = new Float32Array(1024)
    const draw = () => {
      if (digits.current) digits.current.textContent = timeLabel(playback.position)
      const meter = meterCanvas.current?.getContext('2d')
      if (meter) {
        const w = meterWidth,
          h = 230
        meter.clearRect(0, 0, w, h)
        meter.fillStyle = '#141b12'
        meter.fillRect(0, 0, w, h)
        for (let c = 0; c < count; c++) {
          values.fill(0)
          playback.meterValues(c, values)
          let peak = 0,
            energy = 0
          for (const v of values) {
            peak = Math.max(peak, Math.abs(v))
            energy += v * v
          }
          if (peak >= 0.9999) clipped.current = true
          hold.current[c] = Math.max(peak, (hold.current[c] ?? 0) * 0.998)
          const peakDb = 20 * Math.log10(Math.max(1e-6, peak)),
            rmsDb = 10 * Math.log10(Math.max(1e-12, energy / values.length))
          for (let s = 0; s < 48; s++) {
            const db = -s * 1.25,
              lit = peakDb >= db
            meter.fillStyle = lit
              ? db > -3
                ? '#f33122'
                : db > -12
                ? '#eddf29'
                : '#29bd32'
              : '#263829'
            meter.fillRect(6 + c * barStep, 15 + s * 4, barWidth, 3)
          }
          const peakY =
            15 + (Math.min(60, -20 * Math.log10(Math.max(1e-6, hold.current[c]))) / 60) * 192
          meter.fillStyle = '#eef9d4'
          meter.fillRect(6 + c * barStep, peakY, barWidth, 1)
          meter.fillStyle = '#82a5ef'
          meter.fillRect(6 + c * barStep, 15 + (Math.min(60, -rmsDb) / 60) * 192, barWidth, 2)
        }
        meter.fillStyle = clipped.current ? '#ff2525' : '#561b15'
        meter.fillRect(6, 3, multi ? count * barStep - 4 : 42, 7)
        meter.font = '9px Tahoma'
        meter.fillStyle = '#c4cbbf'
        for (let db = 0; db <= 60; db += 12)
          meter.fillText(String(db ? -db : 0), multi ? w - 20 : 55, 19 + (db / 60) * 192)
        if (multi) for (let c = 0; c < count; c++) meter.fillText(String(c + 1), 5 + c * barStep, 222)
        else meter.fillText(playback.channelCount === 1 ? 'Mono' : 'L    R', 9, 222)
      }
      const ctx = canvas.current?.getContext('2d')
      if (ctx) {
        const w = 280,
          h = 122
        ctx.fillStyle = '#0b151b'
        ctx.fillRect(0, 0, w, h)
        ctx.strokeStyle = '#2b3f48'
        ctx.lineWidth = 1
        ctx.font = '9px Tahoma'
        ctx.fillStyle = '#98a4a4'
        for (let db = 0; db >= -100; db -= 20) {
          const y = 9 - db
          ctx.beginPath()
          ctx.moveTo(25, y)
          ctx.lineTo(w, y)
          ctx.stroke()
          ctx.fillText(String(db), 1, y + 3)
        }
        let data = spectrum
        if (playback.isPlaying && playback.analyser) {
          playback.analyser.getFloatFrequencyData(frequency)
          data = frequency
        }
        if (data) {
          ctx.beginPath()
          ctx.strokeStyle = playback.isPlaying ? '#8df27c' : '#e6c85b'
          for (let x = 0; x < 250; x++) {
            const hz = 20 * (rate / 40) ** (x / 249),
              bin = Math.min(data.length - 1, Math.round((hz / (rate / 2)) * (data.length - 1)))
            const y = 9 - Math.max(-100, Math.min(0, data[bin]))
            if (x === 0) ctx.moveTo(x + 25, y)
            else ctx.lineTo(x + 25, y)
          }
          ctx.stroke()
        }
        ctx.fillText('20 Hz', 25, 120)
        ctx.fillText('1k', 150, 120)
        ctx.fillText(`${Math.round(rate / 2000)}k`, 254, 120)
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [playback, spectrum, rate, cursor, meters, analyser, time, count, meterWidth, multi, barWidth, barStep])
  return (
    <>
      {meters && (
        <aside className="meter-dock" style={multi ? { width: meterWidth + 8 } : undefined}>
          <div className="dock-caption">Play Meters</div>
          <canvas
            ref={meterCanvas}
            style={multi ? { width: meterWidth } : undefined}
            width={meterWidth}
            height="230"
            aria-label="Live peak and RMS meters; click to reset peak hold"
            role="button"
            tabIndex={0}
            onClick={() => {
              hold.current = Array.from({ length: 32 }, () => 0)
              clipped.current = false
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                hold.current = [0, 0]
                clipped.current = false
              }
            }}
          />
        </aside>
      )}
      {(time || analyser) && (
        <div className="scope-dock">
          {time && (
            <section>
              <div className="dock-caption">Time Display</div>
              <output className="lcd" ref={digits}>
                {timeLabel(cursor / rate)}
              </output>
            </section>
          )}
          {analyser && (
            <section>
              <div className="dock-caption">
                Spectrum Analysis — {playback.isPlaying ? 'Live' : 'Selection / average'}
              </div>
              <canvas
                ref={canvas}
                width="280"
                height="122"
                aria-label="Frequency spectrum in dBFS"
              />
            </section>
          )}
        </div>
      )}
    </>
  )
}
