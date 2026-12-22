/**
 * PipedProvider — the self-hosted Piped fork as a VideoProvider. Thin wrapper
 * over the existing lib/piped.ts mappers (the ~1000-line normalization we keep
 * reusing). Returns UNFILTERED normalized data; Shorts/non-English filtering is
 * applied by server-api.ts to whatever the router returns, so it stays
 * provider-agnostic.
 */
import type { Video, VideoDetail, PlaylistDetail, SearchResult, ChannelPlaylist } from '../types'
import {
  pipedFetch,
  mapChannelUploads,
  mapChannelPlaylist,
  mapPlaylistDetail,
  mapSearch,
  mapStreamDetail,
} from '../piped'
import type { VideoProvider, ProviderKind } from './types'

type InChannel = Parameters<typeof mapChannelUploads>[0]
type InPlaylist = Parameters<typeof mapPlaylistDetail>[1]
type InSearch = Parameters<typeof mapSearch>[0]
type InPlaylistItem = Parameters<typeof mapChannelPlaylist>[0]
type InStreams = Parameters<typeof mapStreamDetail>[1]

const SEARCH_FILTER: Record<string, string> = {
  video: 'videos',
  channel: 'channels',
  playlist: 'playlists',
  all: 'all',
}

export class PipedProvider implements VideoProvider {
  readonly kind: ProviderKind = 'piped'
  constructor(private readonly baseUrl?: string) {}

  async getPlaylist(id: string, opts?: { timeoutMs?: number }): Promise<PlaylistDetail | null> {
    const p = (await pipedFetch(`playlists/${id}`, undefined, 300, opts?.timeoutMs, this.baseUrl)) as InPlaylist
    return mapPlaylistDetail(id, p)
  }

  async search(query: string, params: Record<string, string> = {}): Promise<SearchResult[]> {
    const filter = SEARCH_FILTER[params.type ?? 'all'] ?? 'all'
    const data = (await pipedFetch(`search`, { q: query, filter }, 0, undefined, this.baseUrl)) as InSearch
    return mapSearch(data).items
  }

  async getChannelVideos(id: string, page = 1): Promise<{ videos: Video[] }> {
    if (page > 1) return { videos: [] }
    const c = (await pipedFetch(`channel/${id}`, undefined, 300, undefined, this.baseUrl)) as InChannel
    return { videos: mapChannelUploads(c).items }
  }

  async getChannelPlaylists(id: string): Promise<ChannelPlaylist[]> {
    const c = (await pipedFetch(`channel/${id}`, undefined, 300, undefined, this.baseUrl)) as InChannel
    const tab = c.tabs?.find(t => /playlist/i.test(t.name ?? ''))
    if (!tab?.data) return []
    const data = (await pipedFetch(`channels/tabs`, { data: tab.data }, 300, undefined, this.baseUrl)) as {
      content?: InPlaylistItem[]
    }
    return (data.content ?? []).map(mapChannelPlaylist).filter(p => p.playlistId)
  }

  // Returns raw piped-proxy-shaped stream URLs; server-api.proxyVideoStreams
  // rewrites them to /api/videoplayback (uniform with yt-dlp).
  async getVideo(id: string, opts?: { revalidate?: number }): Promise<VideoDetail | null> {
    const s = (await pipedFetch(`streams/${id}`, undefined, opts?.revalidate ?? 0, undefined, this.baseUrl)) as InStreams
    return mapStreamDetail(id, s)
  }
}
