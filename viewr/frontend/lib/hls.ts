/**
 * Shared constants for the on-demand HLS VOD endpoints (`/api/hls-vod/...`).
 * Kept out of the route files because Next.js route handlers only allow specific
 * exports — a stray `export const` there gets the route dropped from the build.
 */

/** Segment length (s). Short = faster start + finer seeking; more requests. */
export const SEG_SECONDS = 6
