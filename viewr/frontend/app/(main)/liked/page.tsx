import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { resolveSavedRows, type SavedRow } from '@/lib/server-api'
import { SavedVideoList } from '@/components/ui/SavedVideoList'

export const revalidate = 0

export default async function LikedPage() {
  const profileId = await getServerProfileId()
  const rows = await query<SavedRow>(
    'SELECT video_id, title, author, length_seconds FROM liked_videos WHERE profile_id = $1 ORDER BY liked_at DESC',
    [profileId],
  )
  const videos = await resolveSavedRows(rows)

  return (
    <div className="px-4 sm:px-8 py-6">
      <h1 className="text-yt-text text-2xl font-semibold mb-4">Liked videos</h1>
      <SavedVideoList initialItems={videos} endpoint="/api/liked" emptyLabel="No liked videos yet" />
    </div>
  )
}
