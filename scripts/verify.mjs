// One-shot verification with compact output (keeps review cheap):
// typecheck -> unit tests -> GitHub Pages sub-path build -> HTTP smoke test of the built site.
//   node scripts/verify.mjs [--skip-tests] [--base /swar-studio/]
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const i = process.argv.indexOf('--base')
const base = i > 0 ? process.argv[i + 1] : '/NBSS/'
const results = []

function run(name, cmd, env = {}) {
  const t0 = Date.now()
  const r = spawnSync(cmd, { cwd: root, shell: true, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 })
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  const ok = r.status === 0
  results.push({ name, ok, sec: ((Date.now() - t0) / 1000).toFixed(1) })
  if (!ok) {
    const lines = out.split(/\r?\n/).filter(l => /error|fail|✗|×|FAIL|Error/i.test(l))
    console.log(`\n--- ${name} FAILED (showing ${Math.min(lines.length, 40)} relevant lines) ---\n${(lines.length ? lines : out.split('\n')).slice(0, 40).join('\n')}`)
  } else if (name === 'unit tests') {
    const summary = out.split(/\r?\n/).filter(l => /Test Files|Tests\s/.test(l)).join(' | ')
    results.at(-1).note = summary.replace(/\s+/g, ' ').trim()
  }
  return ok
}

run('typecheck', 'npx tsc -b')
if (!process.argv.includes('--skip-tests')) run('unit tests', 'npx vitest run --passWithNoTests')
const built = run(`build (BASE_PATH=${base})`, 'node scripts/copy-ffmpeg-core.mjs && npx vite build', { BASE_PATH: base })

if (built) {
  const html = readFileSync(join(root, 'dist', 'index.html'), 'utf8')
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:|#)/.test(u))
  const bad = refs.filter(u => !u.startsWith(base))
  results.push({ name: 'asset URLs use base path', ok: bad.length === 0, note: bad.length ? `bad: ${bad.join(', ')}` : `${refs.length} refs ok` })
  const core = existsSync(join(root, 'dist', 'ffmpeg', 'ffmpeg-core.wasm'))
  results.push({ name: 'ffmpeg core deployed', ok: core })

  process.env.PORT = '0' // any free port
  const { startServer } = await import('./serve-pages.mjs')
  const server = await startServer()
  const port = server.address().port
  const fetchOk = async p => { try { const r = await fetch(`http://localhost:${port}${p}`); return r.status } catch { return 0 } }
  const checks = [base, `${base}ffmpeg/ffmpeg-core.js`, ...refs.filter(u => u.startsWith(base)).slice(0, 15)]
  if (existsSync(join(root, 'dist', 'manifest.webmanifest'))) checks.push(`${base}manifest.webmanifest`)
  if (existsSync(join(root, 'dist', 'sw.js'))) checks.push(`${base}sw.js`)
  const statuses = await Promise.all(checks.map(async p => [p, await fetchOk(p)]))
  const failed = statuses.filter(([, s]) => s !== 200)
  results.push({ name: 'served from sub-path (Pages-like)', ok: failed.length === 0, note: failed.length ? failed.map(([p, s]) => `${p}→${s}`).join(', ') : `${statuses.length} URLs → 200` })
  await new Promise(r => server.close(r))
}

console.log('\n=== verify summary ===')
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.sec ? ` (${r.sec}s)` : ''}${r.note ? ` — ${r.note}` : ''}`)
process.exitCode = results.every(r => r.ok) ? 0 : 1
