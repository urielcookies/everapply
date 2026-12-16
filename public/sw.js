// Network-only on purpose: the service worker exists so the app is installable,
// and caching nothing means matches are never stale.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
