import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui'
import type { ClipInfo } from '../types'

export function OrderPreview({ clips }: { clips: ClipInfo[] }) {
  const [index, setIndex] = useState(0)
  const [urls, setUrls] = useState<string[]>([])
  const [playing, setPlaying] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const values = clips.map(c => URL.createObjectURL(c.file))
    setUrls(values); setIndex(0); setPlaying(false)
    return () => values.forEach(url => URL.revokeObjectURL(url))
  }, [clips])
  const clip = clips[index]
  function next() {
    if (index < clips.length - 1) { setPlaying(true); setIndex(index + 1) }
    else { setPlaying(false); video.current?.pause() }
  }
  if (!clip) return null
  return <div className="space-y-2">
    <p className="text-sm text-muted">{index + 1} / {clips.length} · {clip.name} · Original clips; export will apply the selected fit and quality.</p>
    <video ref={video} src={urls[index]} controls playsInline preload="metadata" className="max-h-80 w-full rounded-xl bg-black"
      onLoadedMetadata={e => { e.currentTarget.currentTime = clip.trimStartSec; if (playing) void e.currentTarget.play().catch(() => setPlaying(false)) }}
      onTimeUpdate={e => { if (clip.trimEndSec !== null && e.currentTarget.currentTime >= clip.trimEndSec) { e.currentTarget.pause(); next() } }}
      onEnded={next} />
    <div className="flex gap-2"><Button disabled={index === 0} onClick={() => { setPlaying(false); setIndex(index - 1) }}>Previous clip</Button>
      <Button disabled={index === clips.length - 1} onClick={() => { setPlaying(false); setIndex(index + 1) }}>Next clip</Button></div>
  </div>
}
