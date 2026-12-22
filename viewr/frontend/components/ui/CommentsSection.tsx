'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Avatar } from '@/components/ui/Avatar'
import { toAvatarProxy } from '@/lib/utils'
import { parseDescription } from '@/lib/parse-description'
import type { Comment } from '@/lib/types'
import { ThumbsUp, Heart, BadgeCheck, ChevronDown, ChevronUp } from 'lucide-react'

interface Props {
  videoId: string
}

// How many comments to request on first load, and how many deeper to go each
// time "load more" (or the scroll sentinel) fires. The backend caches the
// deepest pull per video, so growing the limit is a strict superset.
const PAGE = 20

export function CommentsSection({ videoId }: Props) {
  const [comments, setComments] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  // The running depth we've asked the backend for; each "load more" bumps it.
  const depthRef = useRef(PAGE)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  // Reset when the video changes, then load the first page.
  useEffect(() => {
    let cancelled = false
    depthRef.current = PAGE
    setComments([])
    setHasMore(false)
    setLoading(true)
    fetch(`/api/comments/${videoId}?limit=${PAGE}`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return
        setComments(data.comments ?? [])
        setHasMore(Boolean(data.hasMore))
      })
      .catch(() => {
        if (!cancelled) setComments([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [videoId])

  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    const nextDepth = depthRef.current + PAGE
    fetch(`/api/comments/${videoId}?limit=${nextDepth}`)
      .then(r => r.json())
      .then(data => {
        depthRef.current = nextDepth
        setComments(data.comments ?? [])
        setHasMore(Boolean(data.hasMore))
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false))
  }, [videoId, hasMore, loadingMore])

  // Trigger a deeper fetch as the sentinel near the bottom scrolls into view.
  useEffect(() => {
    const node = sentinelRef.current
    if (!node || !hasMore) return
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) loadMore()
      },
      { rootMargin: '400px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasMore, loadMore])

  if (loading) {
    return (
      <div className="space-y-4 mt-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex gap-3 animate-pulse">
            <div className="w-9 h-9 rounded-full bg-yt-bg-hover flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3 bg-yt-bg-hover rounded w-32" />
              <div className="h-3 bg-yt-bg-hover rounded w-full" />
              <div className="h-3 bg-yt-bg-hover rounded w-3/4" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (!comments.length) {
    return <p className="text-yt-text-muted text-sm mt-4">No comments available.</p>
  }

  return (
    <div className="space-y-6 mt-2">
      {comments.map((c, i) => (
        <CommentItem key={c.author + i} comment={c} videoId={videoId} />
      ))}

      {hasMore && (
        <div ref={sentinelRef} className="pt-2">
          <button
            onClick={loadMore}
            disabled={loadingMore}
            className="text-sm text-yt-text-muted hover:text-yt-text disabled:opacity-50 transition-colors"
          >
            {loadingMore ? 'Loading…' : 'Load more comments'}
          </button>
        </div>
      )}
    </div>
  )
}

/** One comment row. `isReply` drops the avatar size and suppresses the reply
 * expander (YouTube threads are only two levels deep). */
function CommentItem({ comment: c, videoId, isReply = false }: { comment: Comment; videoId: string; isReply?: boolean }) {
  const [replies, setReplies] = useState<Comment[]>([])
  const [repliesToken, setRepliesToken] = useState<string | null>(c.repliesToken)
  const [open, setOpen] = useState(false)
  const [loadingReplies, setLoadingReplies] = useState(false)

  const loadReplies = useCallback(() => {
    if (loadingReplies || !repliesToken) return
    setLoadingReplies(true)
    fetch(`/api/comments/${videoId}/replies?token=${encodeURIComponent(repliesToken)}`)
      .then(r => r.json())
      .then(data => {
        setReplies(prev => [...prev, ...(data.comments ?? [])])
        setRepliesToken(data.nextpage ?? null)
      })
      .catch(() => {})
      .finally(() => setLoadingReplies(false))
  }, [videoId, repliesToken, loadingReplies])

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && !replies.length) loadReplies()
  }

  return (
    <div className="flex gap-3">
      <Avatar
        src={toAvatarProxy(c.authorThumbnails?.at(-1)?.url)}
        name={c.author}
        size={isReply ? 'xs' : 'sm'}
        className="flex-shrink-0 mt-0.5"
      />
      <div className="min-w-0 flex-1">
        {c.isPinned && (
          <div className="text-yt-text-muted text-xs mb-1">Pinned</div>
        )}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={
              c.isOwner
                ? 'text-xs font-medium px-2 py-0.5 rounded-full bg-yt-bg-hover text-yt-text'
                : 'text-yt-text text-sm font-medium'
            }
          >
            {c.author}
          </span>
          {c.isVerified && <BadgeCheck size={13} className="text-yt-text-muted flex-shrink-0" />}
          <span className="text-yt-text-muted text-xs">{c.publishedText}</span>
        </div>
        <p className="text-yt-text text-sm mt-1 break-words leading-relaxed">
          {parseDescription(c.contentHtml || c.content)}
        </p>
        <div className="flex items-center gap-3 mt-1.5 text-yt-text-muted text-xs">
          {c.likeCount > 0 && (
            <span className="flex items-center gap-1">
              <ThumbsUp size={12} />
              {c.likeCount.toLocaleString()}
            </span>
          )}
          {c.creatorHearted && (
            <span className="flex items-center gap-1" title="Loved by creator">
              <Heart size={12} className="fill-red-500 text-red-500" />
            </span>
          )}
        </div>

        {!isReply && c.replyCount > 0 && (
          <div className="mt-2">
            <button
              onClick={toggle}
              className="flex items-center gap-1 text-yt-accent text-sm font-medium hover:opacity-80"
            >
              {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              {c.replyCount.toLocaleString()} {c.replyCount === 1 ? 'reply' : 'replies'}
            </button>

            {open && (
              <div className="mt-3 space-y-4">
                {replies.map((r, i) => (
                  <CommentItem key={r.author + i} comment={r} videoId={videoId} isReply />
                ))}
                {loadingReplies && <div className="text-yt-text-muted text-xs">Loading…</div>}
                {!loadingReplies && repliesToken && (
                  <button
                    onClick={loadReplies}
                    className="text-yt-accent text-sm font-medium hover:opacity-80"
                  >
                    Show more replies
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
