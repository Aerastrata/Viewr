import Link from 'next/link'
import { getServerProfileId } from '@/lib/profile-server'
import { getSubscriptionFeedPage } from '@/lib/subscription-feed'
import { toAvatarProxy } from '@/lib/utils'
import { Avatar } from '@/components/ui/Avatar'
import { SubscriptionFeed } from '@/components/ui/SubscriptionFeed'

export const revalidate = 0

export default async function SubscriptionsPage() {
  const profileId = await getServerProfileId()
  const { subs, batch, avatars } = await getSubscriptionFeedPage(profileId, 1)

  if (!subs.length) {
    return (
      <div className="flex flex-col items-center justify-center h-96 gap-2 text-center px-4">
        <p className="text-yt-text font-medium">No subscriptions yet</p>
        <p className="text-yt-text-muted text-sm">
          Subscribe to channels and their latest videos will show up here.
        </p>
      </div>
    )
  }

  return (
    <div className="px-4 sm:px-8 py-6 max-w-[1600px] mx-auto">
      <h1 className="text-yt-text text-2xl font-semibold mb-4">Subscriptions</h1>

      {/* Subscribed-channel chips. Prefer the freshly-derived avatar (the stored
          column holds a proxy URL whose signed CDN token expires); fall back to
          the stored value, then initials. */}
      <div className="flex gap-5 overflow-x-auto pb-4 mb-6 border-b border-yt-border">
        {subs.map(s => (
          <Link
            key={s.channel_id}
            href={`/channel/${s.channel_id}`}
            className="flex flex-col items-center gap-1.5 flex-shrink-0 w-20 group"
          >
            <Avatar
              src={avatars[s.channel_id] || toAvatarProxy(s.avatar ?? undefined) || undefined}
              name={s.author ?? '?'}
              size="lg"
            />
            <span className="text-yt-text-muted group-hover:text-yt-text text-xs text-center line-clamp-1 w-full">
              {s.author}
            </span>
          </Link>
        ))}
      </div>

      {/* Personalized, infinite-scrolling feed of subscription uploads */}
      {batch.length ? (
        <SubscriptionFeed initialVideos={batch} />
      ) : (
        <p className="text-yt-text-muted text-sm py-12 text-center">
          No recent videos from your subscriptions.
        </p>
      )}
    </div>
  )
}
