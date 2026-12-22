// Client-side batching loader for per-video watched progress.
//
// Many VideoCards mount at once (a grid of 25+). Rather than fire one request
// per card, each call to `fetchWatchProgress` joins a short-lived queue that is
// flushed as a single POST /api/progress/batch. Resolvers for every queued id
// are settled from that one response.

export interface WatchProgress {
  position: number
  duration: number | null
}

let queue = new Map<string, ((p: WatchProgress | null) => void)[]>()
let timer: ReturnType<typeof setTimeout> | null = null

function flush() {
  timer = null
  const pending = queue
  queue = new Map()
  const ids = Array.from(pending.keys())

  fetch('/api/progress/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  })
    .then(r => (r.ok ? r.json() : {}))
    .then((data: Record<string, WatchProgress>) => {
      for (const [id, resolvers] of Array.from(pending.entries())) {
        const p = data[id] ?? null
        for (const resolve of resolvers) resolve(p)
      }
    })
    .catch(() => {
      for (const resolvers of Array.from(pending.values())) {
        for (const resolve of resolvers) resolve(null)
      }
    })
}

export function fetchWatchProgress(videoId: string): Promise<WatchProgress | null> {
  return new Promise(resolve => {
    const resolvers = queue.get(videoId)
    if (resolvers) resolvers.push(resolve)
    else queue.set(videoId, [resolve])
    if (!timer) timer = setTimeout(flush, 60)
  })
}
