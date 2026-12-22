import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { resolveSavedRows, type SavedRow } from '@/lib/server-api'
import { LibraryTabs } from '@/components/ui/LibraryTabs'

export const revalidate = 0

type HistoryRow = {
  video_id: string
  title: string
  channel: string
  watched_at: string
}

export default async function LibraryPage() {
  const profileId = await getServerProfileId()
  const [historyRows, watchLaterRows, likedRows] = await Promise.all([
    query<HistoryRow>(`
      SELECT * FROM (
        SELECT DISTINCT ON (video_id) video_id, title, channel, watched_at
        FROM watch_history WHERE profile_id = $1 ORDER BY video_id, watched_at DESC
      ) h ORDER BY watched_at DESC LIMIT 50
    `, [profileId]),
    query<SavedRow>('SELECT video_id, title, author, length_seconds FROM watch_later WHERE profile_id = $1 ORDER BY added_at DESC', [profileId]),
    query<SavedRow>('SELECT video_id, title, author, length_seconds FROM liked_videos WHERE profile_id = $1 ORDER BY liked_at DESC', [profileId]),
  ])

  const [history, watchLater, liked] = await Promise.all([
    resolveSavedRows(historyRows.map(r => ({ video_id: r.video_id, title: r.title, author: r.channel }))),
    resolveSavedRows(watchLaterRows),
    resolveSavedRows(likedRows),
  ])

  return (
    <div className="px-4 sm:px-8 py-6">
      <LibraryTabs history={history} watchLater={watchLater} liked={liked} />
    </div>
  )
}
