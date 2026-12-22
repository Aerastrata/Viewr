/**
 * ProviderRouter — executes an operation against a per-op ordered chain of
 * configured instances, returning the first successful non-empty result and
 * falling back on error or empty. Which instance answers a given op is pure
 * config (instances + routing); with no configured instances it uses the bundled
 * deployment instances so a fresh install still works.
 */
import type { Video, VideoDetail, PlaylistDetail, SearchResult, ChannelPlaylist } from '../types'
import {
  BUNDLED_INSTANCES,
  DEFAULT_KIND_ORDER,
  type Operation,
  type ProviderKind,
  type ProviderConfig,
  type ProviderInstance,
  type VideoProvider,
} from './types'
import { PipedProvider } from './piped'
import { YtDlpProvider } from './ytdlp'
import { InvidiousProvider } from './invidious'

function makeProvider(kind: ProviderKind, url: string): VideoProvider {
  switch (kind) {
    case 'piped':
      return new PipedProvider(url)
    case 'ytdlp':
      return new YtDlpProvider(url)
    case 'invidious':
      return new InvidiousProvider(url)
  }
}

export class ProviderRouter {
  private readonly providers = new Map<string, VideoProvider>()
  private readonly instances: ProviderInstance[]
  private readonly routing: Partial<Record<Operation, string[]>>

  constructor(config: ProviderConfig) {
    if (config.instances.length > 0) {
      this.instances = config.instances
      this.routing = config.routing
    } else {
      // No user instances → bundled deployment instances, keyed by kind as id.
      this.instances = (Object.entries(BUNDLED_INSTANCES) as [ProviderKind, string][])
        .filter(([, url]) => url)
        .map(([kind, url]) => ({ id: kind, kind, url }))
      this.routing = {}
    }
    for (const inst of this.instances) {
      if (inst.url) this.providers.set(inst.id, makeProvider(inst.kind, inst.url))
    }
  }

  /** Ordered instance ids to try for an op: explicit routing if set, else the
   * available instances ordered by the recommended kind preference. */
  private order(op: Operation): string[] {
    const configured = this.routing[op]
    if (configured && configured.length) {
      return configured.filter(id => this.providers.has(id))
    }
    const ids: string[] = []
    for (const kind of DEFAULT_KIND_ORDER[op]) {
      for (const inst of this.instances) {
        if (inst.kind === kind && this.providers.has(inst.id)) ids.push(inst.id)
      }
    }
    return ids
  }

  private async run<T>(
    op: Operation,
    call: (p: VideoProvider) => Promise<T> | undefined,
    ok: (r: T) => boolean,
  ): Promise<T | null> {
    for (const id of this.order(op)) {
      const provider = this.providers.get(id)
      if (!provider) continue
      const attempt = call(provider)
      if (!attempt) continue
      try {
        const result = await attempt
        if (ok(result)) return result
        console.warn(`[providers] ${id}.${op} returned empty — falling back`)
      } catch (e) {
        console.warn(`[providers] ${id}.${op} failed — falling back:`, (e as Error).message)
      }
    }
    return null
  }

  getPlaylist(id: string, opts?: { timeoutMs?: number }): Promise<PlaylistDetail | null> {
    return this.run<PlaylistDetail | null>(
      'playlist',
      p => p.getPlaylist?.(id, opts),
      r => !!r && r.videos.length > 0,
    )
  }

  async search(query: string, params: Record<string, string> = {}): Promise<SearchResult[]> {
    const r = await this.run<SearchResult[]>('search', p => p.search?.(query, params), r => r.length > 0)
    return r ?? []
  }

  async getChannelVideos(id: string, page = 1): Promise<{ videos: Video[] }> {
    const r = await this.run<{ videos: Video[] }>(
      'channelVideos',
      p => p.getChannelVideos?.(id, page),
      r => r.videos.length > 0,
    )
    return r ?? { videos: [] }
  }

  async getChannelPlaylists(id: string): Promise<ChannelPlaylist[]> {
    const r = await this.run<ChannelPlaylist[]>(
      'channelPlaylists',
      p => p.getChannelPlaylists?.(id),
      r => r.length > 0,
    )
    return r ?? []
  }

  getVideo(id: string, opts?: { revalidate?: number }): Promise<VideoDetail | null> {
    return this.run<VideoDetail | null>(
      'video',
      p => p.getVideo?.(id, opts),
      r => !!r && ((r.adaptiveFormats?.length ?? 0) > 0 || (r.formatStreams?.length ?? 0) > 0 || !!r.hlsUrl),
    )
  }
}

/** Build a router from an explicit config (or an empty one → bundled fallback). */
export function buildRouter(config: ProviderConfig = { instances: [], routing: {} }): ProviderRouter {
  return new ProviderRouter(config)
}
