/* Stitch Connect push handlers (M3b, spec §1.6). Loaded by the generated service worker
   (pwa.config.ts → workbox.importScripts). Shows "New message from …"; tapping opens the thread.
   If that thread is already open and in front, the notice is closed at once: browsers require
   every push to show something, and an iPhone stops delivering after a few that do not. */
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch {
    d = {}
  }
  const title = typeof d.title === 'string' && d.title ? d.title : 'Stitch Connect'
  const url = typeof d.url === 'string' && /^\/chat\/[0-9a-f-]{36}$/.test(d.url) ? d.url : '/'
  const tag = typeof d.tag === 'string' ? d.tag : ''
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const reading = wins.some((w) => w.focused && w.visibilityState === 'visible' && new URL(w.url).pathname === url)
      const options = { body: typeof d.body === 'string' ? d.body : '', icon: '/brand/stitch-logo.png', data: { url } }
      if (tag) Object.assign(options, { tag, renotify: true })
      await self.registration.showNotification(title, options)
      if (reading && tag) (await self.registration.getNotifications({ tag })).forEach((n) => n.close())
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin)
      if (win) {
        await win.focus()
        if ('navigate' in win) return win.navigate(url).catch(() => self.clients.openWindow(url))
        return undefined
      }
      return self.clients.openWindow(url)
    })(),
  )
})
