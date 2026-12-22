import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { resolveSavedRows } from '@/lib/server-api'
import { HistoryList } from '@/components/ui/HistoryList'

export const revalidate = 0

type HistoryRow = {
  video_id: string
  title: string
  channel: string
  watched_at: string
  is_short: boolean
}

export default async function HistoryPage() {
  const profileId = await getServerProfileId()
  const rows = await query<HistoryRow>(`
    SELECT * FROM (
      SELECT DISTINCT ON (video_id)
        video_id, title, channel, watched_at, is_short
      FROM watch_history
      WHERE profile_id = $1
      ORDER BY video_id, watched_at DESC
    ) AS h
    ORDER BY watched_at DESC
    LIMIT 100
  `, [profileId])

  const videos = await resolveSavedRows(
    rows.map(r => ({ video_id: r.video_id, title: r.title, author: r.channel })),
  )
  const items = rows.map((r, i) => ({ video: videos[i], watchedAt: r.watched_at, isShort: r.is_short }))

  return (
    <div className="px-4 sm:px-8 py-6">
      <HistoryList initialItems={items} />
    </div>
  )
}
