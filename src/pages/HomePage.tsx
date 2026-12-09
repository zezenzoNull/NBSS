import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, AudioLines, Film, FolderOpen, HardDrive, HelpCircle, Settings, Trash2, Upload } from 'lucide-react'
import { Badge, Button, Card, Notice } from '../components/ui'
import { listRecent, removeRecent, type RecentProject } from '../app/recentProjects'
import { setPendingFiles } from '../app/pendingFiles'

const actionClass = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 font-semibold transition hover:brightness-110'
const kinds = { auto: 'Automatic restoration', studio: 'Advanced studio', video: 'Video joiner' }

export default function HomePage() {
  const [projects, setProjects] = useState<RecentProject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [importMessage, setImportMessage] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  useEffect(() => {
    let active = true
    void listRecent(6).then(items => { if (active) setProjects(items) })
      .catch(() => { if (active) setError('Recent projects are unavailable in this browser session. You can still open a tool.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const importFiles = (files: File[]) => {
    const audio = files.filter(file => file.type.startsWith('audio/') || (!file.type.startsWith('video/') && /\.(wav|mp3|flac|m4a|aac|ogg|opus|aiff?)$/i.test(file.name)))
    const video = files.filter(file => file.type.startsWith('video/') || (!file.type.startsWith('audio/') && /\.(mp4|mov|m4v|mkv|webm|avi|3gp)$/i.test(file.name)))
    if (audio.length && video.length) {
      setImportMessage('Choose audio files or video clips together, then import again.')
      return
    }
    if (audio.length) { setPendingFiles('auto', audio); void navigate('/audio/auto') }
    else if (video.length) { setPendingFiles('video', video); void navigate('/video') }
    else if (files.length) setImportMessage('Choose an audio recording or video clip to begin.')
  }
  return <div className="space-y-10 sm:space-y-12">
    <section className="relative overflow-hidden rounded-3xl border border-border bg-surface px-5 py-8 sm:px-9 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-20 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
      <div className="relative max-w-2xl">
        <div className="mb-5 flex items-center gap-2 text-sm text-muted"><HardDrive size={16} aria-hidden="true" /><span>On your device. In your hands.</span></div>
        <h1 className="text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">Old favourites.<br /><span className="text-accent">A clearer tomorrow.</span></h1>
        <p className="mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-lg">Bring warmth back to treasured recordings. Turn a gallery of moments into one film. A small studio, right here on your device.</p>
        <div className="mt-6 flex flex-wrap gap-2"><Badge>Local processing</Badge><Badge>No account needed</Badge><Badge>Audio & video</Badge></div>
      </div>
    </section>
    <section aria-label="Your tools" className="grid gap-5 md:grid-cols-2">
      <Card className="relative flex flex-col overflow-hidden !p-6 sm:!p-8">
        <div className="mb-8 flex items-start justify-between"><span className="rounded-2xl bg-accent/10 p-3 text-accent"><AudioLines size={32} aria-hidden="true" /></span><span className="font-mono text-xs text-muted">01 / AUDIO</span></div>
        <h2 className="text-2xl font-semibold tracking-tight">Audio Restoration</h2>
        <p className="mt-2 leading-relaxed text-muted">Clean and restore damaged or old recordings.</p>
        <p className="mt-4 mb-8 text-sm leading-relaxed text-muted">Start with a guided restoration, or shape every detail in the studio.</p>
        <div className="mt-auto flex flex-col gap-3">
          <Link to="/audio/auto" className={`${actionClass} bg-accent text-accent-fg`}>Automatic Restoration<ArrowRight size={18} aria-hidden="true" /></Link>
          <Link to="/audio/studio" className={`${actionClass} border border-border bg-surface-2 text-text`}>Advanced Studio</Link>
        </div>
      </Card>
      <Card className="relative flex flex-col overflow-hidden !p-6 sm:!p-8">
        <div className="mb-8 flex items-start justify-between"><span className="rounded-2xl bg-accent-2/10 p-3 text-accent-2"><Film size={32} aria-hidden="true" /></span><span className="font-mono text-xs text-muted">02 / VIDEO</span></div>
        <h2 className="text-2xl font-semibold tracking-tight">Video Joiner</h2>
        <p className="mt-2 leading-relaxed text-muted">Combine and compress videos into one file.</p>
        <p className="mt-4 mb-8 text-sm leading-relaxed text-muted">Gather your clips, choose their order, and make something worth sharing.</p>
        <Link to="/video" className={`${actionClass} mt-auto border border-border bg-surface-2 text-text`}>Merge Videos<ArrowRight size={18} aria-hidden="true" /></Link>
      </Card>
    </section>
    <nav aria-label="Quick links" className="flex flex-wrap gap-3">
      <Button onClick={() => input.current?.click()}><Upload size={18} aria-hidden="true" />Import files</Button>
      <input ref={input} aria-label="Import audio or video files" type="file" accept="audio/*,video/*" multiple hidden onChange={event => {
        importFiles(Array.from(event.target.files ?? [])); event.target.value = ''
      }} />
      <Link to="/settings" className={`${actionClass} !min-h-10 !px-4 !py-2 !font-medium hover:bg-surface-2`}><Settings size={18} aria-hidden="true" />Settings</Link>
      <Link to="/help" className={`${actionClass} !min-h-10 !px-4 !py-2 !font-medium hover:bg-surface-2`}><HelpCircle size={18} aria-hidden="true" />Help</Link>
    </nav>
    {importMessage && <Notice>{importMessage}</Notice>}
    <section aria-labelledby="recent-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="recent-heading" className="text-xl font-semibold">Recent local projects</h2><span className="text-sm text-muted">On this device</span></div>
      {error && <Notice tone="warning">{error}</Notice>}
      {loading ? <p role="status" className="text-muted">Reading recent projects…</p> : projects.length ? <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {projects.map(project => <li key={project.id} className="flex items-center gap-3 p-3 sm:px-5">
          <Link to={project.route} className="min-w-0 flex-1 rounded-lg py-2">
            <span className="block truncate font-medium">{project.title}</span>
            <span className="text-sm text-muted">{kinds[project.kind]} · {new Date(project.updatedAt).toLocaleDateString()}</span>
          </Link>
          <Button variant="ghost" aria-label={`Remove ${project.title} from recents`} onClick={async () => {
            try { await removeRecent(project.id); setProjects(items => items.filter(item => item.id !== project.id)) }
            catch { setError('Could not remove this recent project. Try again.') }
          }} className="px-2"><Trash2 size={18} aria-hidden="true" /></Button>
        </li>)}
      </ul> : <Card className="flex flex-col items-center gap-3 border-dashed py-9 text-center"><FolderOpen size={28} className="text-muted" aria-hidden="true" /><h3 className="font-medium">A fresh start</h3><p className="max-w-md text-sm leading-relaxed text-muted">Your recent projects will appear here when a tool saves them. Open a tool or import a file to begin.</p></Card>}
      <p className="text-xs leading-relaxed text-muted">Recent entries are shortcuts. Keep your source files and exported results in a safe place.</p>
    </section>
  </div>
}
