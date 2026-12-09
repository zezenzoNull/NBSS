import { useEffect, useState } from 'react'
import { DndContext, KeyboardSensor, TouchSensor, MouseSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, useSortable, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Badge, Button, Card, formatBytes, formatTime } from '../../../components/ui'
import type { ClipInfo } from '../types'

export function ClipList({ clips, pending, disabled, onMove, onRemove, onTrim }: {
  clips: ClipInfo[]; pending: Set<string>; disabled: boolean
  onMove: (from: number, to: number) => void; onRemove: (id: string) => void
  onTrim: (id: string, start: number, end: number) => void
}) {
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
    if (!disabled && over && active.id !== over.id) onMove(clips.findIndex(c => c.id === active.id), clips.findIndex(c => c.id === over.id))
  }}>
    <SortableContext items={clips.map(c => c.id)} strategy={verticalListSortingStrategy}>
      <ol aria-label="Clips in output order" className="space-y-3">
        {clips.map((clip, index) => <ClipCard key={clip.id} clip={clip} index={index} count={clips.length}
          pending={pending.has(clip.id)} disabled={disabled} onMove={onMove} onRemove={onRemove} onTrim={onTrim} />)}
      </ol>
    </SortableContext>
  </DndContext>
}
function ClipCard({ clip, index, count, pending, disabled, onMove, onRemove, onTrim }: {
  clip: ClipInfo; index: number; count: number; pending: boolean; disabled: boolean
  onMove: (from: number, to: number) => void; onRemove: (id: string) => void
  onTrim: (id: string, start: number, end: number) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: clip.id, disabled })
  const [editing, setEditing] = useState(false)
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-testid="clip-card">
    <Card className="!p-3">
      <div className="flex gap-3">
        {pending ? <div aria-label="Reading metadata" className="h-20 w-28 shrink-0 animate-pulse rounded-lg bg-surface-2" />
          : clip.thumbnailUrl ? <img src={clip.thumbnailUrl} alt="" className="h-20 w-28 shrink-0 rounded-lg bg-black object-contain" />
            : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">Video</div>}
        <div className="min-w-0 flex-1">
          <div className="break-all font-medium">{index + 1}. {clip.name}</div>
          {pending ? <p className="text-sm text-muted">Reading video…</p> : clip.error ? <div className="mt-1"><Badge tone="danger">Error · excluded</Badge><p className="mt-1 text-sm text-danger">{clip.error}</p></div>
            : <p className="mt-1 text-sm text-muted">{formatTime(clip.durationSec)} · {clip.width}×{clip.height} · {clip.fps?.toFixed(1) ?? '?'} fps · {formatBytes(clip.sizeBytes)}<br />
              {clip.hasAudio ? `Audio: ${clip.audioCodec ?? 'yes'}` : 'No audio · silence will be added'} · {clip.videoCodec}
              {(clip.trimStartSec > 0 || clip.trimEndSec !== null) && <span className="block text-accent">Trim: {clip.trimStartSec.toFixed(2)}–{(clip.trimEndSec ?? clip.durationSec).toFixed(2)} s</span>}</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        <Button {...attributes} {...listeners} disabled={disabled} aria-label={`Drag ${clip.name}`} className="touch-none">⠿ Reorder</Button>
        <Button disabled={disabled || index === 0} aria-label={`Move ${clip.name} up`} onClick={() => onMove(index, index - 1)}>▲</Button>
        <Button disabled={disabled || index === count - 1} aria-label={`Move ${clip.name} down`} onClick={() => onMove(index, index + 1)}>▼</Button>
        {!pending && !clip.error && <Button disabled={disabled} aria-expanded={editing} onClick={() => setEditing(!editing)}>Trim</Button>}
        <Button disabled={disabled} aria-label={`Remove ${clip.name}`} onClick={() => onRemove(clip.id)}>Remove</Button>
      </div>
      {editing && !pending && !clip.error && <TrimEditor clip={clip} disabled={disabled} onTrim={onTrim} />}
    </Card>
  </li>
}
function TrimEditor({ clip, disabled, onTrim }: { clip: ClipInfo; disabled: boolean; onTrim: (id: string, start: number, end: number) => void }) {
  const [start, setStart] = useState(String(clip.trimStartSec)), [end, setEnd] = useState(String(clip.trimEndSec ?? clip.durationSec))
  const [preview, setPreview] = useState<string>()
  const invalid = !Number.isFinite(Number(start)) || !Number.isFinite(Number(end)) || Number(start) < 0 || Number(end) > clip.durationSec || Number(end) - Number(start) < 0.1
  useEffect(() => {
    const url = URL.createObjectURL(clip.file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [clip.file])
  return <div className="mt-3 space-y-2 border-t border-border pt-3">
    <video src={preview} controls preload="metadata" className="max-h-48 w-full rounded-lg bg-black" onLoadedMetadata={e => { e.currentTarget.currentTime = clip.trimStartSec }} />
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm">Start (seconds)<input className="mt-1 block h-10 w-32 rounded border border-border bg-surface-2 p-2" type="number" min="0" step="0.01" value={start} disabled={disabled} onChange={e => setStart(e.target.value)} /></label>
      <label className="text-sm">End (seconds)<input className="mt-1 block h-10 w-32 rounded border border-border bg-surface-2 p-2" type="number" max={clip.durationSec} step="0.01" value={end} disabled={disabled} onChange={e => setEnd(e.target.value)} /></label>
      <Button disabled={disabled || invalid} onClick={() => onTrim(clip.id, Number(start), Number(end))}>Apply trim</Button>
    </div>
    {invalid && <p className="text-sm text-warning">Choose a valid range of at least 0.1 seconds within this clip.</p>}
  </div>
}
