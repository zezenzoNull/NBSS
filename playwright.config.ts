import { defineConfig } from '@playwright/test'
const preview = process.env.VIDEO_PREVIEW === '1'
const port = preview ? 5180 : 5179
export default defineConfig({
  testDir: './e2e', testMatch: /video(-fast)?.spec.ts/, timeout: 180_000, expect: { timeout: 30_000 },
  fullyParallel: false, workers: 1,
  use: { channel: 'msedge', baseURL: `http://localhost:${port}`, acceptDownloads: true,
    viewport: { width: 412, height: 915 }, trace: 'retain-on-failure' },
  webServer: { command: `npx vite ${preview ? 'preview ' : ''}--port ${port} --strictPort`, url: `http://localhost:${port}`, reuseExistingServer: !process.env.CI },
})
