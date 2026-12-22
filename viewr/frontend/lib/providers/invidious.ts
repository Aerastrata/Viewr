/**
 * InvidiousProvider — a configurable Invidious instance as a VideoProvider.
 * Invidious effectively defined the normalized shape Viewr uses, so mapping is
 * mostly pass-through; we only coerce a few required Video fields that Invidious
 * may omit. Disabled unless an instance URL is configured.
 */
import type { Video, PlaylistDetail, SearchResult } from '../types'
import { BUNDLED_INSTANCES, type VideoProvider, type ProviderKind } from './types'

const INVIDIOUS_TIMEOUT_MS = 15_000

interface InvVideo {
  videoId?: string
  title?: string
  author?: string
  authorId?: string
  authorUrl?: string
  videoThumbnails?: { quality: string; url: string; width: number; height: number }[]
  description?: string
  lengthSeconds?: number
  viewCount?: number
  published?: number
  publishedText?: string
  liveNow?: boolean
  isUpcoming?: boolean
}

function toVideo(v: InvVideo): Video {
  return {
    videoId: v.videoId ?? '',
    title: v.title ?? '',
    author: v.author ?? '',
    authorId: v.authorId ?? '',
    authorUrl: v.authorUrl ?? (v.authorId ? `/channel/${v.authorId}` : ''),
    videoThumbnails: v.videoThumbnails ?? [],
    description: v.description ?? '',
    descriptionHtml: '',
    lengthSeconds: v.lengthSeconds ?? 0,
    viewCount: v.viewCount ?? 0,
    published: v.published ?? 0,
    publishedText: v.publishedText ?? '',
    isUpcoming: v.isUpcoming ?? false,
    liveNow: v.liveNow ?? false,
  }
}

export class InvidiousProvider implements VideoProvider {
  readonly kind: ProviderKind = 'invidious'
  constructor(private readonly baseUrl: string = BUNDLED_INSTANCES.invidious) {}

  private get enabled() {
    return this.baseUrl.length > 0
  }

  private async get<T>(path: string): Promise<T> {
    if (!this.enabled) throw new Error('invidious: no instance configured')
    const url = `${this.baseUrl.replace(/\/+$/, '')}/api/v1/${path.replace(/^\/+/, '')}`
    const res = await fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(INVIDIOUS_TIMEOUT_MS) })
    if (!res.ok) throw new Error(`invidious ${path} → ${res.status}`)
    return res.json() as Promise<T>
  }

  async getPlaylist(id: string): Promise<PlaylistDetail | null> {
    const p = await this.get<{
      title?: string
      author?: string
      authorId?: string
      description?: string
      videoCount?: number
      videos?: InvVideo[]
    }>(`playlists/${encodeURIComponent(id)}`)
    return {
      title: p.title ?? '',
      playlistId: id,
      author: p.author ?? '',
      authorId: p.authorId ?? '',
      description: p.description ?? '',
      videoCount: p.videoCount ?? (p.videos?.length ?? 0),
      videos: (p.videos ?? []).map(toVideo),
    }
  }

  async search(query: string, params: Record<string, string> = {}): Promise<SearchResult[]> {
    const qs = new URLSearchParams({ q: query, type: params.type ?? 'video' })
    const rows = await this.get<(InvVideo & { type?: string })[]>(`search?${qs.toString()}`)
    return (rows ?? [])
      .filter(r => (r.type ?? 'video') === 'video')
      .map(r => ({
        type: 'video' as const,
        videoId: r.videoId,
        title: r.title,
        author: r.author,
        authorId: r.authorId,
        videoThumbnails: r.videoThumbnails,
        lengthSeconds: r.lengthSeconds,
        viewCount: r.viewCount,
        publishedText: r.publishedText,
      }))
  }

  async getChannelVideos(id: string, page = 1): Promise<{ videos: Video[] }> {
    if (page > 1) return { videos: [] }
    const data = await this.get<{ videos?: InvVideo[] }>(`channels/${encodeURIComponent(id)}/videos`)
    return { videos: (data.videos ?? []).map(toVideo) }
  }
}
