/* Update hand-over for RICK Labour Manager (loaded into the app's service worker, before push-sw.js).

   From 2.4.0 a new version waits for the user's "Update now" (the page posts SKIP_WAITING, which Workbox
   handles). Apps older than 2.4.0 have no update popup, so on those phones the new worker must take over
   by itself: their page then reloads into the new version on its own (vite-plugin-pwa autoUpdate).

   How the worker tells them apart: every 2.4.0+ worker leaves a marker cache when it starts. No marker =
   the phone is still running an old worker (or this is the first install) → take over now. */
const RICK_SW_MARKER = 'rick-sw-protocol-2'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .has(RICK_SW_MARKER)
      .then((has) => (has ? undefined : self.skipWaiting()))
      .catch(() => undefined),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.open(RICK_SW_MARKER).catch(() => undefined))
})
