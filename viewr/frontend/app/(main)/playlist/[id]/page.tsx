import { notFound } from 'next/navigation'
import { Lock, Globe } from 'lucide-react'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { resolveSavedRows, type SavedRow } from '@/lib/server-api'
import { SavedVideoList } from '@/components/ui/SavedVideoList'

export const revalidate = 0

interface Props {
  params: Promise<{ id: string }>
}

export default async function PlaylistDetailPage({ params }: Props) {
  const { id } = await params
  const profileId = await getServerProfileId()

  const meta = await query<{ title: string; description: string | null; visibility: string }>(
    'SELECT title, description, visibility FROM playlists WHERE id = $1 AND profile_id = $2',
    [id, profileId],
  )
  if (!meta.length) notFound()
  const { title, description, visibility } = meta[0]

  const rows = await query<SavedRow>(
    'SELECT video_id, title, author, length_seconds FROM playlist_items WHERE playlist_id = $1 ORDER BY added_at DESC',
    [id],
  )
  const videos = await resolveSavedRows(rows)

  return (
    <div className="px-4 sm:px-8 py-6">
      <div className="mb-4">
        <h1 className="text-yt-text text-2xl font-semibold">{title}</h1>
        <p className="mt-1 flex items-center gap-1.5 text-yt-text-muted text-sm">
          {visibility === 'public' ? <Globe size={14} /> : <Lock size={14} />}
          {visibility === 'public' ? 'Public' : 'Private'} · {videos.length} videos
        </p>
        {description && <p className="mt-2 text-yt-text text-sm whitespace-pre-wrap">{description}</p>}
      </div>
      <SavedVideoList
        initialItems={videos}
        endpoint={`/api/playlists/${id}/items`}
        emptyLabel="This playlist is empty"
      />
    </div>
  )
}
