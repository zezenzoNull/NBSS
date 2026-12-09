// Serves dist/ the way GitHub Pages does: under a project sub-path, static files only,
// NO COOP/COEP headers (so SharedArrayBuffer is unavailable, exactly like Pages).
//   node scripts/serve-pages.mjs [--base /swar-studio/] [--port 4173]
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const arg = (name, def) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : def
}
const base = arg('--base', process.env.BASE_PATH ?? '/swar-studio/')
const port = Number(arg('--port', process.env.PORT ?? 4173))
const dist = fileURLToPath(new URL('../dist/', import.meta.url))

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain', '.woff2': 'font/woff2',
}

export function startServer() {
  return new Promise(resolve => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x')
      if (!url.pathname.startsWith(base)) {
        res.writeHead(404).end('Not found (outside base path)')
        return
      }
      let rel = decodeURIComponent(url.pathname.slice(base.length)) || 'index.html'
      if (rel.endsWith('/')) rel += 'index.html'
      const file = normalize(join(dist, rel))
      if (!file.startsWith(normalize(dist))) { res.writeHead(403).end(); return }
      if (!existsSync(file) || !statSync(file).isFile()) {
        // GitHub Pages serves 404.html for unknown paths
        const nf = join(dist, '404.html')
        if (existsSync(nf)) { res.writeHead(404, { 'content-type': TYPES['.html'] }); createReadStream(nf).pipe(res) }
        else res.writeHead(404).end('Not found')
        return
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
      createReadStream(file).pipe(res)
    })
    server.listen(port, '127.0.0.1', () => resolve(server))
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  await startServer()
  console.log(`GitHub-Pages-like server: http://localhost:${port}${base}`)
}
