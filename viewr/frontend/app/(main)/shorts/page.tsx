import Link from 'next/link'
import { ShortsPlayer } from '@/components/player/ShortsPlayer'
import { getServerProfileId } from '@/lib/profile-server'
import type { ShortItem } from '@/lib/types'

export const revalidate = 0

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

// Shorts entry point — opens the vertical feed on the first available Short for
// the active profile. The player then pulls the rest of the queue client-side.
export default async function ShortsIndexPage() {
  const profileId = await getServerProfileId()
  let initial: ShortItem | null = null
  try {
    const url = new URL(`${BACKEND_URL}/shorts`)
    url.searchParams.set('limit', '1')
    url.searchParams.set('profile_id', profileId)
    const r = await fetch(url.toString(), { cache: 'no-store' })
    const d = (await r.json()) as { shorts?: ShortItem[] }
    initial = d.shorts?.[0] ?? null
  } catch {
    initial = null
  }

  if (!initial) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-2 text-center px-4">
        <p className="text-yt-text font-medium">No Shorts to show</p>
        <p className="text-yt-text-muted text-sm max-w-sm">
          Subscribe to channels that post Shorts and they’ll appear here.{' '}
          <Link href="/" className="text-blue-400 hover:underline">Back to home</Link>.
        </p>
      </div>
    )
  }

  return <ShortsPlayer initial={initial} />
}
