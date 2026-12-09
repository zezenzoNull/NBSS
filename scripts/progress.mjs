// Progress tracker CLI used by the lead (Claude) to drive the live dashboard.
//   node scripts/progress.mjs init                      -> write default plan
//   node scripts/progress.mjs task <id> <state> [note]  -> state: pending|running|done|failed
//   node scripts/progress.mjs log <who> <message...>    -> append an event line
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '.progress')
mkdirSync(dir, { recursive: true })
const statusFile = join(dir, 'status.json')
const eventsFile = join(dir, 'events.log')
const now = () => new Date().toISOString()

const PLAN = [
  { id: 'research', title: 'Research repos, models, video tech', owner: 'claude', estMin: 5, after: [] },
  { id: 'A', title: 'App shell, home, PWA, GitHub Pages deploy', owner: 'codex', estMin: 40, after: ['research'], log: 'codex-A.log' },
  { id: 'B', title: 'Video Joiner (WebCodecs + ffmpeg.wasm fallback)', owner: 'codex', estMin: 70, after: ['research'], log: 'codex-B.log' },
  { id: 'C', title: 'Audio DSP engine + Automatic Restoration', owner: 'codex', estMin: 80, after: ['research'], log: 'codex-C.log' },
  { id: 'review1', title: 'Review, merge and test A/B/C', owner: 'claude', estMin: 25, after: ['A', 'B', 'C'] },
  { id: 'D', title: 'Advanced Restoration Studio editor', owner: 'codex', estMin: 80, after: ['review1'], log: 'codex-D.log' },
  { id: 'E', title: 'Capacitor Android project + APK pipeline', owner: 'codex', estMin: 35, after: ['review1'], log: 'codex-E.log' },
  { id: 'F', title: 'Optional AI backend + E2E tests + docs', owner: 'codex', estMin: 45, after: ['review1'], log: 'codex-F.log' },
  { id: 'final', title: 'Final review, verification, report', owner: 'claude', estMin: 30, after: ['D', 'E', 'F'] },
]

const load = () => (existsSync(statusFile) ? JSON.parse(readFileSync(statusFile, 'utf8')) : null)
const save = s => writeFileSync(statusFile, JSON.stringify(s, null, 2))
const event = (who, msg) => appendFileSync(eventsFile, `${now()}\t${who}\t${msg}\n`)

const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'init') {
  save({ startedAt: now(), tasks: PLAN.map(t => ({ ...t, state: 'pending' })) })
  event('claude', 'Plan initialised')
} else if (cmd === 'task') {
  const [id, state, ...note] = args
  const s = load()
  const t = s.tasks.find(x => x.id === id)
  if (!t) throw new Error(`unknown task ${id}`)
  t.state = state
  if (state === 'running') t.startedAt = now()
  if (state === 'done' || state === 'failed') t.endedAt = now()
  if (note.length) t.note = note.join(' ')
  save(s)
  event(t.owner, `${id} → ${state}${note.length ? ` (${note.join(' ')})` : ''}`)
} else if (cmd === 'log') {
  const [who, ...msg] = args
  event(who, msg.join(' '))
} else {
  console.log('usage: init | task <id> <state> [note] | log <who> <msg>')
}
