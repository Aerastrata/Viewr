/**
 * Provider abstraction — the server-side "translation layer".
 *
 * Viewr can source each operation (playlist / search / channel / video) from any
 * configured **instance** — a (service + URL) pair — with a per-operation ordered
 * chain (primary → fallbacks). There is no built-in instance: the user brings
 * their own URLs. When a profile has configured no instances at all, the router
 * falls back to the bundled deployment's env instances so a fresh install still
 * works. Each provider returns Viewr's normalized types (lib/types.ts) so they're
 * interchangeable.
 */
import type { Video, VideoDetail, PlaylistDetail, SearchResult, ChannelPlaylist } from '../types'

export type ProviderKind = 'piped' | 'ytdlp' | 'invidious'

export type Operation = 'playlist' | 'search' | 'channelVideos' | 'channelPlaylists' | 'video'

export const OPERATIONS: Operation[] = [
  'playlist',
  'search',
  'channelVideos',
  'channelPlaylists',
  'video',
]

export interface VideoProvider {
  readonly kind: ProviderKind
  getPlaylist?(id: string, opts?: { timeoutMs?: number }): Promise<PlaylistDetail | null>
  search?(query: string, params?: Record<string, string>): Promise<SearchResult[]>
  getChannelVideos?(id: string, page?: number): Promise<{ videos: Video[] }>
  getChannelPlaylists?(id: string): Promise<ChannelPlaylist[]>
  getVideo?(id: string, opts?: { revalidate?: number }): Promise<VideoDetail | null>
}

/** A configured source: a service pinned to an instance URL. `id` is stable and
 * referenced by the per-op routing chains. */
export interface ProviderInstance {
  id: string
  kind: ProviderKind
  url: string
  label?: string
}

/** Per-profile provider config (persisted in the settings blob under `providers`).
 * `instances` are the sources the user added; `routing` orders them per operation
 * (first = primary, rest = fallbacks), by instance id. */
export interface ProviderConfig {
  instances: ProviderInstance[]
  routing: Partial<Record<Operation, string[]>>
}

/** Which service kinds to prefer per op when routing isn't explicitly set — used
 * to auto-order available instances and to drive the bundled fallback. */
export const DEFAULT_KIND_ORDER: Record<Operation, ProviderKind[]> = {
  playlist: ['ytdlp', 'piped'],
  search: ['piped', 'ytdlp'],
  channelVideos: ['piped', 'ytdlp'],
  channelPlaylists: ['piped'],
  // yt-dlp first: it is the more reliable stream source and yields full DASH
  // adaptiveFormats; Piped stays as the fallback.
  video: ['ytdlp', 'piped'],
}

/** Bundled deployment instances (env-overridable). Only used as a fallback when a
 * profile has configured no instances of its own, so a fresh install still works.
 * Not surfaced as a "built-in" option in the picker. */
export const BUNDLED_INSTANCES: Record<ProviderKind, string> = {
  piped: process.env.PIPED_API_URL ?? 'http://piped-backend:8080',
  ytdlp: process.env.YTDLP_API_URL ?? 'http://viewr-ytdlp:8080',
  invidious: process.env.INVIDIOUS_API_URL ?? '',
}
