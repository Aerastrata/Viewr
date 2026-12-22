import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { AccountManager } from '@/components/account/AccountManager'

export const revalidate = 0

interface ProfileRow {
  id: string
  name: string
  color: string
  accent: string
  avatar: string | null
  email: string | null
  locked: boolean
}

export default async function AccountPage() {
  const profileId = await getServerProfileId()
  const rows = await query<ProfileRow>(
    `SELECT id, name, color, accent, avatar, email,
            (password_hash IS NOT NULL) AS locked
     FROM profiles WHERE id = $1`,
    [profileId],
  )
  const profile = rows[0]

  if (!profile) {
    return <div className="px-4 py-10 text-center text-yt-text-muted">Profile not found.</div>
  }

  return (
    <div className="px-4 py-8 sm:px-8">
      <AccountManager profile={profile} />
    </div>
  )
}
