/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// BASE_PATH is set by the GitHub Pages workflow to "/<repo>/". Locally and in the
// Android build it stays "./" (relative) so assets resolve from any location.
const base = process.env.BASE_PATH ?? './'

export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), VitePWA({
    registerType: 'autoUpdate',
    injectRegister: false,
    scope: base,
    includeAssets: ['logo.svg', 'icons/*.png'],
    manifest: {
      name: 'NeeruAI — Audio Restoration & Video Joiner',
      short_name: 'NeeruAI',
      description: 'Restore treasured recordings and combine videos, locally on your device.',
      theme_color: '#0b0d12',
      background_color: '#0b0d12',
      display: 'standalone',
      start_url: '.',
      scope: '.',
      id: '.',
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,png}'],
      globIgnores: ['ffmpeg/**'],
      maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      cleanupOutdatedCaches: true,
      // Take control on first visit so the app works offline without an extra reload.
      clientsClaim: true,
      skipWaiting: true,
      navigateFallback: 'index.html',
      navigateFallbackDenylist: [/\/ffmpeg\//],
      runtimeCaching: [{
        urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/ffmpeg\//.test(url.pathname),
        handler: 'CacheFirst',
        options: {
          // Retain legacy cache names so the NeeruAI rename preserves offline data.
          cacheName: 'swar-ffmpeg-core-v1',
          cacheableResponse: { statuses: [200] },
          expiration: { maxEntries: 6, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true },
        },
      }],
    },
  })],
  build: { target: 'es2022' },
  worker: { format: 'es' },
  optimizeDeps: { include: ['mediabunny', '@mediabunny/aac-encoder'], exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx', 'src/**/*.test.ts', 'src/**/*.test.tsx'],
    testTimeout: 60_000,
  },
})
