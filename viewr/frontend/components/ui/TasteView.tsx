'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Users } from 'lucide-react'
import { SubscribeButton } from './SubscribeButton'
import { cn } from '@/lib/utils'

interface NamedCount {
  name: string
  count: number
}

interface InterestVideo {
  videoId: string
  title: string
}

export interface Interest {
  id: number
  label: string
  size: number
  weight: number
  tags: NamedCount[]
  channels: NamedCount[]
  videos: InterestVideo[]
}

export interface Creator {
  channel: string
  channelId: string
  avatar: string
  count: number
  subscribed: boolean
}

// A few canonical tags read better with custom casing than a plain capitalize.
const LABELS: Record<string, string> = { diy: 'DIY', auto: 'Cars & Autos' }
function label(tag: string): string {
  return LABELS[tag] ?? tag.charAt(0).toUpperCase() + tag.slice(1)
}

function InterestRow({ interest }: { interest: Interest }) {
  const [open, setOpen] = useState(false)
  const pct = Math.max(6, Math.round(interest.weight * 100))

  return (
    <div className="overflow-hidden rounded-xl border border-yt-border bg-yt-bg-card">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-yt-bg-hover"
      >
        <ChevronDown
          size={18}
          className={cn('shrink-0 text-yt-text-muted transition-transform', open && 'rotate-180')}
        />
        <span className="font-medium text-yt-text">{label(interest.label)}</span>
        <span className="ml-1 text-xs text-yt-text-muted">
          {interest.size} {interest.size === 1 ? 'video' : 'videos'}
        </span>
        <div className="ml-auto flex w-32 items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-yt-bg-hover">
            <div className="h-full rounded-full bg-blue-500" style={{ width: `${pct}%` }} />
          </div>
          <span className="w-9 text-right text-xs text-yt-text-muted">{pct}%</span>
        </div>
      </button>

      {open && (
        <div className="border-t border-yt-border px-5 py-4">
          {interest.tags.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-yt-text-muted">
                Topics
              </div>
              <div className="flex flex-wrap gap-2">
                {interest.tags.map(t => (
                  <span
                    key={t.name}
                    className="rounded-full bg-yt-bg-hover px-3 py-1 text-sm text-yt-text"
                    title={`${t.count} ${t.count === 1 ? 'video' : 'videos'}`}
                  >
                    {label(t.name)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {interest.channels.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-yt-text-muted">
                Channels
              </div>
              <div className="flex flex-wrap gap-2 text-sm text-yt-text-muted">
                {interest.channels.map((c, i) => (
                  <span key={c.name}>
                    {c.name}
                    {i < interest.channels.length - 1 && <span className="ml-2">·</span>}
                  </span>
                ))}
              </div>
            </div>
          )}

          {interest.videos.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-yt-text-muted">
                Example videos
              </div>
              <ul className="space-y-1.5">
                {interest.videos.map(v => (
                  <li key={v.videoId}>
                    <Link
                      href={`/watch?v=${v.videoId}`}
                      className="line-clamp-1 text-sm text-yt-text hover:text-blue-500"
                    >
                      {v.title || v.videoId}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function CreatorRow({ creator }: { creator: Creator }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-yt-border bg-yt-bg-card px-4 py-3">
      {creator.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={creator.avatar} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-yt-bg-hover text-yt-text-muted">
          {creator.channel.charAt(0).toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-yt-text">{creator.channel}</div>
        <div className="text-xs text-yt-text-muted">
          {creator.count} watched {creator.count === 1 ? 'video' : 'videos'}
        </div>
      </div>
      {creator.channelId && (
        <SubscribeButton
          channelId={creator.channelId}
          author={creator.channel}
          avatar={creator.avatar}
          initialSubscribed={creator.subscribed}
        />
      )}
    </div>
  )
}

export function TasteView({
  interests,
  creators,
}: {
  interests: Interest[]
  creators: Creator[]
}) {
  return (
    <>
      <section className="mb-8">
        <h2 className="mb-3 text-lg font-medium text-yt-text">Your interest clusters</h2>
        <p className="mb-4 text-sm text-yt-text-muted">
          The engine groups what you watch into separate tastes and recommends within each, so
          unrelated interests don&rsquo;t blur together. Expand one to see what&rsquo;s inside it.
        </p>
        {interests.length === 0 ? (
          <div className="rounded-xl border border-yt-border bg-yt-bg-card p-6 text-sm text-yt-text-muted">
            Not enough watch history yet to pull out distinct interests.
          </div>
        ) : (
          <div className="space-y-2.5">
            {interests.map(i => (
              <InterestRow key={i.id} interest={i} />
            ))}
          </div>
        )}
      </section>

      <section className="mb-8">
        <div className="mb-3 flex items-center gap-2">
          <Users size={18} className="text-yt-text-muted" />
          <h2 className="text-lg font-medium text-yt-text">Creators you watch most</h2>
        </div>
        <p className="mb-4 text-sm text-yt-text-muted">
          Channels you come back to. The engine surfaces more from these, and you can subscribe
          right here.
        </p>
        {creators.length === 0 ? (
          <div className="rounded-xl border border-yt-border bg-yt-bg-card p-6 text-sm text-yt-text-muted">
            Once you&rsquo;ve watched a few videos from the same channel, they&rsquo;ll show up here.
          </div>
        ) : (
          <div className="space-y-2.5">
            {creators.map(c => (
              <CreatorRow key={c.channel} creator={c} />
            ))}
          </div>
        )}
      </section>
    </>
  )
}
