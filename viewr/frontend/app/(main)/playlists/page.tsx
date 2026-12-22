import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { PlaylistGrid, type PlaylistRow } from '@/components/ui/PlaylistGrid'

export const revalidate = 0

export default async function PlaylistsPage() {
  const profileId = await getServerProfileId()
  const playlists = await query<PlaylistRow>(
    `SELECT p.id, p.title, p.visibility,
            COUNT(i.id)::int AS item_count,
            (SELECT video_id FROM playlist_items
              WHERE playlist_id = p.id ORDER BY added_at DESC LIMIT 1) AS cover_video_id
       FROM playlists p
       LEFT JOIN playlist_items i ON i.playlist_id = p.id
      WHERE p.profile_id = $1
      GROUP BY p.id
      ORDER BY p.updated_at DESC`,
    [profileId],
  )

  return (
    <div className="px-4 sm:px-8 py-6 max-w-[1600px] mx-auto">
      <h1 className="text-yt-text text-2xl font-semibold mb-4">Playlists</h1>
      <PlaylistGrid initial={playlists} />
    </div>
  )
}
