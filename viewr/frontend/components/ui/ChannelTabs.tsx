'use client'

import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ChannelHome, type HomeRow } from '@/components/channel/ChannelHome'
import { ChannelVideos } from '@/components/channel/ChannelVideos'
import { ChannelLive } from '@/components/channel/ChannelLive'
import { ChannelPlaylists } from '@/components/channel/ChannelPlaylists'
import { ChannelSearch } from '@/components/channel/ChannelSearch'
import type { Video, ChannelPlaylist } from '@/lib/types'

type Tab = 'home' | 'videos' | 'live' | 'playlists'

interface Props {
  channelId: string
  channelName: string
  description?: string
  videos: Video[]
  playlists: ChannelPlaylist[]
  homeRows: HomeRow[]
  liveVideos: Video[]
  liveHasMore: boolean
  authorAvatar?: string
}

export function ChannelTabs({
  channelId,
  channelName,
  videos,
  playlists,
  homeRows,
  liveVideos,
  liveHasMore,
  authorAvatar,
}: Props) {
  const [tab, setTab] = useState<Tab>('home')
  const [searching, setSearching] = useState(false)

  const tabs: { key: Tab; label: string }[] = [
    { key: 'home', label: 'Home' },
    { key: 'videos', label: 'Videos' },
    ...(liveVideos.length ? [{ key: 'live' as Tab, label: 'Live' }] : []),
    ...(playlists.length ? [{ key: 'playlists' as Tab, label: 'Playlists' }] : []),
  ]

  return (
    <div>
      {/* Sticky tab bar with a search toggle on the right. */}
      <div className="sticky top-14 z-10 mb-6 flex items-center justify-between bg-yt-bg">
        <div className="flex">
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => {
                setTab(t.key)
                setSearching(false)
              }}
              className={cn(
                'px-4 py-3 text-sm font-medium transition-colors',
                tab === t.key && !searching
                  ? 'text-yt-text border-b-2 border-yt-text'
                  : 'text-yt-text-muted hover:text-yt-text',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setSearching(s => !s)}
          aria-label={searching ? 'Close search' : 'Search channel'}
          className="mr-1 grid h-9 w-9 place-items-center rounded-full text-yt-text hover:bg-yt-bg-hover"
        >
          {searching ? <X size={20} /> : <Search size={20} />}
        </button>
      </div>

      {searching ? (
        <ChannelSearch channelId={channelId} onClose={() => setSearching(false)} authorAvatar={authorAvatar} />
      ) : (
        <>
          {tab === 'home' && (
            <ChannelHome channelName={channelName} videos={videos} homeRows={homeRows} authorAvatar={authorAvatar} />
          )}
          {tab === 'videos' && <ChannelVideos channelId={channelId} authorAvatar={authorAvatar} />}
          {tab === 'live' && (
            <ChannelLive
              channelId={channelId}
              initialVideos={liveVideos}
              initialHasMore={liveHasMore}
              authorAvatar={authorAvatar}
            />
          )}
          {tab === 'playlists' && <ChannelPlaylists playlists={playlists} />}
        </>
      )}
    </div>
  )
}
