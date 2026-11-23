/* Push notifications for RICK Labour Manager (loaded into the app's service worker).
   A push carries { title, body, url, action, tag }. Tapping the notification or its button opens the
   entry: an open app window is focused and navigated; otherwise the app opens at that page (a signed-out
   user signs in first and is then taken there). */
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch {
    d = { title: 'RICK Labour', body: event.data ? event.data.text() : '' }
  }
  const title = d.title || 'RICK Labour'
  event.waitUntil(
    self.registration
      .showNotification(title, {
        body: d.body || '',
        tag: d.tag,
        icon: '/pwa-192.png',
        badge: '/pwa-192.png',
        data: { url: d.url || '/notifications' },
        actions: [{ action: 'open', title: d.action || 'View' }],
      })
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((list) => list.forEach((c) => c.postMessage({ type: 'rick-notification' }))),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => c.url.startsWith(self.location.origin))
      if (win) return win.focus().then(() => ('navigate' in win ? win.navigate(url) : undefined))
      return self.clients.openWindow(url)
    }),
  )
})
