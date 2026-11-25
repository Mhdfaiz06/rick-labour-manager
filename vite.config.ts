import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { releaseNoteFor, type VersionInfo } from './src/features/pwa/version.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
// Fails the build when this version has no release notes (see release-notes.json).
const release = releaseNoteFor(JSON.parse(readFileSync(new URL('./release-notes.json', import.meta.url), 'utf8')), pkg.version)

/** /version.json: what the running apps compare themselves with to notice an update (never cached). */
function versionManifest(): Plugin {
  const info: VersionInfo = {
    version: pkg.version,
    // eslint-disable-next-line no-restricted-syntax -- a release timestamp, not a business date
    released_at: new Date().toISOString(),
    required: release.required,
    min_supported_version: release.min_supported_version,
    notes: release.notes,
  }
  const json = JSON.stringify(info, null, 2) + '\n'
  return {
    name: 'rick-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(json)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: json })
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // This version's release notes, shown once after updating ("What's new") – works offline.
    __RELEASE_NOTES__: JSON.stringify(release.notes),
  },
  plugins: [
    react(),
    tailwindcss(),
    versionManifest(),
    VitePWA({
      // The app asks before switching to a new version (update popup, src/features/pwa/appUpdate.ts).
      registerType: 'prompt',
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
        // public/sw-update.js: a phone still on an app older than 2.4.0 switches to the new version by
        // itself (those apps have no update popup). public/push-sw.js: phone notifications.
        importScripts: ['sw-update.js', 'push-sw.js'],
        clientsClaim: true,
        // A new version waits until the user taps "Update now" (the page sends SKIP_WAITING) or every
        // window of the old version is closed.
        skipWaiting: false,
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
