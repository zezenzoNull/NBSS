import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Explicit BASE_PATH wins; repository Pages gets /repo/, user/organization Pages gets /. */
export function computeBasePath(env = process.env) {
  const explicit = env.BASE_PATH?.trim()
  if (explicit === '.' || explicit === './') return './'
  const repository = env.GITHUB_REPOSITORY?.split('/')[1]
  const path = explicit || (repository ? (/\.github\.io$/i.test(repository) ? '/' : `/${repository}/`) : './')
  if (path === './') return path
  if (!/^\/?[\w./-]*\/?$/.test(path) || path.includes('..') || path.includes('//')) {
    throw new Error('BASE_PATH must be a local URL path, for example /swar-studio/.')
  }
  const normalized = path.replace(/^\/+|\/+$/g, '')
  return normalized ? `/${normalized}/` : '/'
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = computeBasePath()
  console.log(`Building GitHub Pages bundle with BASE_PATH=${base}`)
  // npm_execpath avoids Windows .cmd quoting and works with paths containing spaces.
  const result = process.env.npm_execpath
    ? spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], { stdio: 'inherit', env: { ...process.env, BASE_PATH: base } })
    // A fixed command also supports direct `node scripts/build-pages.mjs` on Windows.
    : spawnSync('npm run build', { shell: true, stdio: 'inherit', env: { ...process.env, BASE_PATH: base } })
  if (result.error) { console.error(result.error.message); process.exit(1) }
  process.exit(result.status ?? 1)
}
