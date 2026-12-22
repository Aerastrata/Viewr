const CACHE = 'viewr-shell-v1'

// Static shell URLs to precache on install
const SHELL = [
  '/',
  '/search',
  '/tv',
  '/offline',
]

// ── Install: precache shell ────────────────────────────────────────────────

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
  )
})

// ── Activate: drop old caches ──────────────────────────────────────────────

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// ── Fetch: tiered caching strategy ────────────────────────────────────────

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)

  // 1. Never intercept: cross-origin, video streams, backend direct calls
  if (url.origin !== self.location.origin) return
  if (url.pathname.includes('videoplayback'))     return
  if (url.pathname.includes('latest_version'))    return

  // 2. Never cache: API proxy routes (always need fresh data)
  if (url.pathname.startsWith('/api/')) return

  // 3. Cache-first for immutable Next.js static bundles
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached
        return fetch(request).then(response => {
          const clone = response.clone()
          caches.open(CACHE).then(c => c.put(request, clone))
          return response
        })
      })
    )
    return
  }

  // 4. Stale-while-revalidate for navigation requests (HTML pages)
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE).then(async cache => {
        const cached = await cache.match(request)
        const networkFetch = fetch(request)
          .then(response => {
            if (response.ok) cache.put(request, response.clone())
            return response
          })
          .catch(() => cached ?? caches.match('/offline'))

        // Return cached immediately, revalidate in background
        return cached ?? networkFetch
      })
    )
  }
})
