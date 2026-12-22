// Bridges the player and the WatchLogger: a video only counts as "watched" once
// it has actually been played for a meaningful amount, not the instant its page
// mounts. This stops trailers/autoplay/brief glances from polluting the taste
// history (and the recommender) with views that never really happened.
export const WATCH_EVENT = 'viewr:watched'

// A view counts after this many seconds of playback, or this fraction of the
// video — whichever comes first, so both long videos and short clips qualify.
const WATCH_LOG_MIN_SECONDS = 10
const WATCH_LOG_MIN_FRACTION = 0.3

export interface WatchedDetail {
  videoId: string
}

/**
 * Returns a `timeupdate` handler that fires the watched event exactly once, when
 * playback first crosses the threshold. Reset per video by creating a new one.
 */
export function createWatchedSignal(videoId: string | undefined) {
  let fired = false
  return (positionSeconds: number, durationSeconds: number) => {
    if (fired || !videoId) return
    const meaningful =
      positionSeconds >= WATCH_LOG_MIN_SECONDS ||
      (durationSeconds > 0 && positionSeconds / durationSeconds >= WATCH_LOG_MIN_FRACTION)
    if (!meaningful) return
    fired = true
    window.dispatchEvent(new CustomEvent<WatchedDetail>(WATCH_EVENT, { detail: { videoId } }))
  }
}
