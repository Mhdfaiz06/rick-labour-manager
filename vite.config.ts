import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // Build time (UTC) – only used to notice that a new version loaded.
    // eslint-disable-next-line no-restricted-syntax -- a timestamp, not a business date
    __BUILD_ID__: JSON.stringify(new Date().toISOString().slice(0, 19)),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'RICK Labour Manager',
        short_name: 'RICK Labour',
        description: 'Weekly labour attendance and wages for RICK Package B',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#FFFFFF',
        background_color: '#F4F6F9',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // Never serve API calls from the cache.
        navigateFallbackDenylist: [/^\/(rest|auth|functions)\//],
        cleanupOutdatedCaches: true,
        // Phone notifications (push + tap to open the entry) – public/push-sw.js.
        importScripts: ['push-sw.js'],
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Stable vendor chunks: they rarely change, so phones keep them cached across app updates.
        manualChunks(id: string) {
          if (/node_modules[\\/]@supabase[\\/]/.test(id)) return 'vendor-supabase'
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'vendor-react'
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
})
