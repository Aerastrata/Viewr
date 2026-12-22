/**
 * YtDlpProvider — Viewr's yt-dlp backend (viewr/ytdlp/main.py) as a
 * VideoProvider. The service already returns Viewr's normalized JSON, so this is
 * a thin fetch wrapper. Best for playlists: yt-dlp handles YouTube's format
 * churn and paginates fully (proved: 995-video playlists in one call).
 *
 * Streams are intentionally not implemented here (Phase 2).
 */
import type { Video, VideoDetail, PlaylistDetail, SearchResult } from '../types'
import { BUNDLED_INSTANCES, type VideoProvider, type ProviderKind } from './types'

// yt-dlp extraction can take a couple seconds for large lists; allow generous
// headroom (the service caches successes for 5 min).
const YTDLP_TIMEOUT_MS = 45_000

export class YtDlpProvider implements VideoProvider {
  readonly kind: ProviderKind = 'ytdlp'
  constructor(private readonly baseUrl: string = BUNDLED_INSTANCES.ytdlp) {}

  private async get<T>(path: string, timeoutMs = YTDLP_TIMEOUT_MS): Promise<T> {
    const url = `${this.baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
    const res = await fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) throw new Error(`ytdlp ${path} → ${res.status}`)
    return res.json() as Promise<T>
  }

  async getPlaylist(id: string, opts?: { timeoutMs?: number }): Promise<PlaylistDetail | null> {
    return this.get<PlaylistDetail>(`playlist/${encodeURIComponent(id)}`, opts?.timeoutMs ?? YTDLP_TIMEOUT_MS)
  }

  async search(query: string, params: Record<string, string> = {}): Promise<SearchResult[]> {
    const qs = new URLSearchParams({ q: query, type: params.type ?? 'video' })
    return this.get<SearchResult[]>(`search?${qs.toString()}`)
  }

  async getChannelVideos(id: string, page = 1): Promise<{ videos: Video[] }> {
    if (page > 1) return { videos: [] }
    return this.get<{ videos: Video[] }>(`channel/${encodeURIComponent(id)}/videos`)
  }

  // Full stream resolution: the service returns a VideoDetail with adaptive
  // formats (with derived DASH ranges) + piped-proxy-shaped URLs. Slower than
  // metadata ops (extract + per-format header fetch), so a longer timeout.
  async getVideo(id: string): Promise<VideoDetail | null> {
    return this.get<VideoDetail>(`video/${encodeURIComponent(id)}`, YTDLP_TIMEOUT_MS)
  }
}
