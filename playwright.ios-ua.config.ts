// Runs the video E2E with an iPhone Safari user agent so the WebKit audio-decode
// fallback path (main-thread decodeAudioData) is exercised in Chromium.
import base from './playwright.config'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  ...base,
  use: { ...base.use, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' },
})
