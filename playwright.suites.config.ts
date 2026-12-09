// Runs the audio and production (/NBSS/) suites with the shared Edge settings.
// SUITE=audio (default) | pages ; LIVE=1 targets the deployed GitHub Pages site.
import { defineConfig } from '@playwright/test'
import shared from './playwright.config'
const suite = process.env.SUITE || 'audio', pages = suite !== 'audio', live = process.env.LIVE === '1'
const base = live ? 'https://zezenzonull.github.io/NBSS/' : 'http://127.0.0.1:4173/NBSS/'
export default defineConfig({
  ...shared, testMatch: pages ? 'pages-prod.spec.ts' : 'audio.spec.ts', timeout: 240_000,
  outputDir: 'test-results/' + (live ? 'live' : suite),
  use: { ...shared.use, actionTimeout: 30_000, baseURL: pages ? base : shared.use?.baseURL },
  webServer: pages ? (live ? undefined : { command: 'node scripts/serve-pages.mjs --base /NBSS/ --port 4173', url: base, reuseExistingServer: true }) : shared.webServer,
})
