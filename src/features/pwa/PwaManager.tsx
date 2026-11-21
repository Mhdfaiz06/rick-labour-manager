import { useEffect } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { useToast } from '../../components/ui/Toast'
import { readStore, writeStore } from '../../lib/storage'
import { S } from '../../lib/strings'

const BUILD_KEY = 'rick.build'
let registered = false

/**
 * Registers the service worker (autoUpdate: a new deploy is installed in the
 * background and the page reloads into it). Checks for updates hourly and
 * whenever the app comes back to the foreground, and shows "App updated"
 * after a new version has loaded.
 */
export function PwaManager() {
  const toast = useToast()

  useEffect(() => {
    const last = readStore(BUILD_KEY)
    if (last && last !== __BUILD_ID__) toast.success(S.pwa.updated)
    writeStore(BUILD_KEY, __BUILD_ID__)
  }, [toast])

  useEffect(() => {
    if (registered || import.meta.env.DEV || !('serviceWorker' in navigator)) return
    registered = true
    registerSW({
      immediate: true,
      onRegisteredSW(_url, reg) {
        if (!reg) return
        const check = () => {
          if (navigator.onLine) void reg.update().catch(() => {})
        }
        window.setInterval(check, 60 * 60 * 1000)
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check()
        })
      },
    })
  }, [])

  return null
}
