// Run after: BASE_PATH=/swar-studio/ npx vite build
// Uses an installed Chrome/Edge channel, or Playwright's bundled Chromium.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { chromium } from '@playwright/test'

const base = '/swar-studio/'
const root = resolve('dist')
const html = await readFile(resolve(root, 'index.html'), 'utf8')
const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]).filter(url => /\.(?:js|css|svg|png|webmanifest)$/.test(url))
assert(assetUrls.length > 0)
assert(assetUrls.every(url => url.startsWith(base)), `Unexpected asset URLs: ${assetUrls}`)
const manifest = JSON.parse(await readFile(resolve(root, 'manifest.webmanifest'), 'utf8'))
assert.equal(manifest.start_url, '.')
assert.equal(manifest.scope, '.')
assert.equal(new URL(manifest.scope, `http://localhost${base}manifest.webmanifest`).pathname, base)
const sw = await readFile(resolve(root, 'sw.js'), 'utf8')
assert(!/url:["'][^"']*ffmpeg-core\.wasm/.test(sw), 'FFmpeg WASM must not be precached')
assert(sw.includes('CacheFirst') && sw.includes('swar-ffmpeg-core-v1'))

const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' }
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname
    if (!path.startsWith(base)) { response.writeHead(404).end(); return }
    const file = resolve(root, decodeURIComponent(path.slice(base.length)) || 'index.html')
    if (!file.startsWith(`${root}/`) && !file.startsWith(`${root}\\`)) { response.writeHead(403).end(); return }
    const data = await readFile(file)
    response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
    response.end(data)
  } catch { response.writeHead(404).end() }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync)
let browser
try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}${base}`)
  await page.getByRole('heading', { name: 'Audio Restoration', exact: true }).waitFor()
  await page.getByText('A fresh start', { exact: true }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Automatic Restoration', exact: true }).getAttribute('href'), '#/audio/auto')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Mobile horizontal overflow')
  await mkdir('test-results/app', { recursive: true })
  await page.screenshot({ path: 'test-results/app/home-mobile.png', fullPage: true })
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await page.reload()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.screenshot({ path: 'test-results/app/home-desktop-light.png', fullPage: true })
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await page.getByLabel('Default restoration preset').selectOption('gentle')
  await page.reload()
  assert.equal(await page.getByLabel('Default restoration preset').inputValue(), 'gentle')
  await page.getByRole('button', { name: 'Clear local data', exact: true }).click()
  await page.getByRole('dialog').waitFor()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('link', { name: 'About & licences', exact: true }).click()
  await page.getByRole('heading', { name: 'About & third-party licences', exact: true }).waitFor()
  const registrationScope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return new URL(registration.scope).pathname
  })
  assert.equal(registrationScope, base)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const precache = await page.evaluate(async () => {
    const keys = (await caches.keys()).filter(name => name.includes('precache'))
    return (await Promise.all(keys.map(async name => (await (await caches.open(name)).keys()).map(request => request.url)))).flat()
  })
  assert(precache.length > 5)
  assert(!precache.some(url => url.includes('/ffmpeg/')), 'FFmpeg must be lazy, never precached')
  assert(existsSync(resolve(root, 'ffmpeg/ffmpeg-core.wasm')), 'Run npm run build once to copy FFmpeg before building the sub-path bundle')
  const wasmBytes = await page.evaluate(async base => {
    const response = await fetch(`${base}ffmpeg/ffmpeg-core.wasm`)
    if (!response.ok) throw new Error(`Core fetch failed: ${response.status}`)
    const reader = response.body.getReader()
    let size = 0
    while (true) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.length }
    return size
  }, base)
  assert(wasmBytes > 1024 * 1024)
  await page.waitForFunction(async base => !!(await (await caches.open('swar-ffmpeg-core-v1')).match(`${base}ffmpeg/ffmpeg-core.wasm`)), base)
  // Real IndexedDB CRUD in Chrome; unit tests mock only this browser boundary.
  await page.evaluate(async () => {
    const request = indexedDB.open('swar-recent-projects', 1)
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('projects', 'readwrite')
      transaction.objectStore('projects').put({ id: 'browser-smoke', kind: 'auto', title: 'Browser smoke project', updatedAt: Date.now(), route: '/audio/auto' })
      transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error)
    })
    const root = await navigator.storage.getDirectory()
    const handle = await root.getFileHandle('smoke-temp.txt', { create: true })
    const writable = await handle.createWritable(); await writable.write('temporary'); await writable.close()
    db.close()
  })
  await page.getByRole('link', { name: 'Swar Studio home' }).click()
  await page.getByText('Browser smoke project', { exact: true }).waitFor()
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await page.getByRole('button', { name: 'Clear local data', exact: true }).click()
  await page.getByRole('button', { name: 'Clear data', exact: true }).click()
  await page.getByText(/Recent projects and app-private temporary files cleared/).waitFor()
  assert.equal(await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    return (await Array.fromAsync(root.keys())).length
  }), 0)
  await page.getByRole('link', { name: 'Swar Studio home' }).click()
  await page.getByText('A fresh start', { exact: true }).waitFor()
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('heading', { name: 'Audio Restoration', exact: true }).waitFor()
  await page.getByRole('link', { name: 'Help', exact: true }).click()
  await page.getByRole('heading', { name: 'Getting started', exact: true }).waitFor()
  assert.equal(await page.evaluate(async base => (await fetch(`${base}ffmpeg/ffmpeg-core.wasm`)).ok, base), true)
  assert.deepEqual(errors, [], 'Unexpected browser errors')
  console.log(`PASS: ${assetUrls.length} sub-path asset URLs; manifest scope/start URL; live SW scope ${registrationScope}; lazy FFmpeg WASM (${wasmBytes} bytes) cached on demand and fetched offline; mobile/desktop render; persistent theme/default; real IndexedDB/OPFS cleanup; offline reload and lazy route.`)
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
