import Link from 'next/link'
import { Database } from 'lucide-react'
import { getServerProfileId } from '@/lib/profile-server'
import { TasteView, type Interest, type Creator } from '@/components/ui/TasteView'

export const revalidate = 0

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

interface TasteTag {
  tag: string
  count: number
  weight: number
}

interface Taste {
  tags: TasteTag[]
  interests: Interest[]
  creators: Creator[]
  videos: number
  tagged: number
  enabled: boolean
}

// A few canonical tags read better with custom casing than a plain capitalize.
const LABELS: Record<string, string> = { diy: 'DIY', auto: 'Cars & Autos' }
function label(tag: string): string {
  return LABELS[tag] ?? tag.charAt(0).toUpperCase() + tag.slice(1)
}

// Map a 0–1 weight onto a chip size so the strongest interests read largest,
// like a weighted tag cloud.
function sizeClass(weight: number): string {
  if (weight >= 0.8) return 'text-2xl px-5 py-2.5'
  if (weight >= 0.55) return 'text-xl px-4 py-2'
  if (weight >= 0.3) return 'text-lg px-4 py-1.5'
  return 'text-base px-3 py-1.5'
}

async function getTaste(profileId: string): Promise<Taste> {
  try {
    const url = new URL(`${BACKEND_URL}/taste`)
    url.searchParams.set('profile_id', profileId)
    const res = await fetch(url.toString(), { cache: 'no-store' })
    if (!res.ok) throw new Error('bad status')
    return await res.json()
  } catch {
    return { tags: [], interests: [], creators: [], videos: 0, tagged: 0, enabled: false }
  }
}

export default async function DataPage() {
  const profileId = await getServerProfileId()
  const taste = await getTaste(profileId)
  const tags = taste.tags ?? []
  const interests = taste.interests ?? []
  const creators = taste.creators ?? []

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-8">
      <div className="mb-2 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-yt-bg-hover text-blue-500">
          <Database size={20} />
        </span>
        <h1 className="text-2xl font-semibold text-yt-text">Your data in Viewr</h1>
      </div>
      <p className="mb-8 text-sm text-yt-text-muted">
        Everything the recommendation engine has worked out about your taste, in plain tags.
        It&rsquo;s built only from what you watch on this profile and never leaves your server.
      </p>

      <section className="mb-8">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-medium text-yt-text">What the engine thinks you like</h2>
          {tags.length > 0 && (
            <span className="text-xs text-yt-text-muted">
              from {taste.tagged} of {taste.videos} watched videos
            </span>
          )}
        </div>

        {!taste.enabled ? (
          <div className="rounded-xl border border-yt-border bg-yt-bg-card p-6 text-sm text-yt-text-muted">
            Tag-based personalisation is turned off, so the engine isn&rsquo;t building a taste
            profile right now.
          </div>
        ) : tags.length === 0 ? (
          <div className="rounded-xl border border-yt-border bg-yt-bg-card p-6 text-sm text-yt-text-muted">
            Nothing yet. Once you&rsquo;ve watched a few videos, the interests the engine picks up
            on will show up here.
          </div>
        ) : (
          <>
            {/* Weighted cloud — strongest interests render largest. */}
            <div className="mb-6 flex flex-wrap items-center gap-2.5">
              {tags.map(t => (
                <span
                  key={t.tag}
                  className={`rounded-full bg-yt-bg-hover font-medium text-yt-text ${sizeClass(t.weight)}`}
                  title={`${t.count} watched ${t.count === 1 ? 'video' : 'videos'}`}
                >
                  {label(t.tag)}
                </span>
              ))}
            </div>

            {/* Ranked strength bars — how each interest weighs relative to the top. */}
            <div className="space-y-2.5 rounded-xl border border-yt-border bg-yt-bg-card p-5">
              {tags.map(t => (
                <div key={t.tag} className="flex items-center gap-3">
                  <span className="w-28 shrink-0 truncate text-sm text-yt-text">{label(t.tag)}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-yt-bg-hover">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${Math.max(6, Math.round(t.weight * 100))}%` }}
                    />
                  </div>
                  <span className="w-10 shrink-0 text-right text-xs text-yt-text-muted">{t.count}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {taste.enabled && (interests.length > 0 || creators.length > 0) && (
        <TasteView interests={interests} creators={creators} />
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-medium text-yt-text">Where this comes from</h2>
        <div className="rounded-xl border border-yt-border bg-yt-bg-card p-5 text-sm text-yt-text">
          <p className="mb-3 text-yt-text-muted">
            These tags are derived from your watch history. The engine reads the topics of videos
            you&rsquo;ve watched, maps them onto a fixed set of categories, and weights each one by
            how often it shows up.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-yt-text-muted">
            <li>Stronger tags pull more weight in your recommendations.</li>
            <li>Tags fade as your viewing changes &mdash; they always reflect recent habits.</li>
            <li>Clear your <Link href="/history" className="text-blue-500 hover:underline">watch history</Link> and the engine forgets what it learned.</li>
          </ul>
        </div>
      </section>

      <Link
        href="/settings"
        className="inline-block rounded-full bg-yt-bg-hover px-5 py-2 text-sm font-medium text-yt-text hover:bg-yt-border"
      >
        Manage in Settings
      </Link>
    </div>
  )
}
