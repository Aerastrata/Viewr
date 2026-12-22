import Link from 'next/link'
import type { ReactNode } from 'react'

/**
 * Render a Piped video description into React nodes.
 *
 * Piped returns the description as a constrained HTML subset — `<a href>`
 * anchors (links, hashtags, timestamps), `<br>` line breaks, and HTML entities
 * (`&apos;`, `&amp;`, …). Rendered as plain text it shows as one solid block
 * with raw markup, so we parse it instead.
 *
 * We DON'T use `dangerouslySetInnerHTML`: parsing into nodes lets us both keep
 * it safe (only anchors/breaks survive; any other tag is stripped) and rewrite
 * YouTube links to internal Viewr routes so they stay in-app.
 */

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => NAMED[name])
}

/**
 * Map a YouTube URL onto an internal Viewr route so description links open
 * in-app rather than bouncing to youtube.com. Non-YouTube links stay external.
 */
function rewriteHref(href: string): { internal: boolean; href: string } {
  let u: URL
  try {
    u = new URL(href)
  } catch {
    return { internal: false, href }
  }
  const host = u.hostname.replace(/^www\./, '')
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const v = u.searchParams.get('v')
    if (u.pathname === '/watch' && v) {
      const t = u.searchParams.get('t')
      return { internal: true, href: `/watch?v=${v}${t ? `&t=${t}` : ''}` }
    }
    if (u.pathname.startsWith('/channel/')) {
      return { internal: true, href: `/channel/${u.pathname.slice('/channel/'.length)}` }
    }
    if (u.pathname.startsWith('/hashtag/')) {
      const tag = decodeURIComponent(u.pathname.slice('/hashtag/'.length))
      return { internal: true, href: `/search?q=${encodeURIComponent('#' + tag)}` }
    }
  }
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1)
    if (id) return { internal: true, href: `/watch?v=${id}` }
  }
  return { internal: false, href }
}

const LINK_CLASS = 'text-yt-accent hover:underline'

function anchor(href: string, label: string, key: number): ReactNode {
  const { internal, href: dest } = rewriteHref(href)
  return internal ? (
    <Link key={key} href={dest} className={LINK_CLASS}>{label}</Link>
  ) : (
    <a key={key} href={dest} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>{label}</a>
  )
}

// Anchor tag (capturing href + inner text) OR a line break. `[\s\S]` rather
// than `.` with the dotAll flag so the inner text may span lines without
// requiring an es2018 target.
const TOKEN = /<a\s+[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>|<br\s*\/?>/gi
// A bare URL sitting in plain text (Piped leaves some unwrapped).
const BARE_URL = /https?:\/\/[^\s<]+/g

/** Linkify bare URLs inside an already entity-decoded plain-text segment. */
function linkifyText(text: string, keyStart: number): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let key = keyStart
  let m: RegExpExecArray | null
  BARE_URL.lastIndex = 0
  while ((m = BARE_URL.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    out.push(anchor(m[0], m[0], key++))
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function parseDescription(html: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let last = 0
  let key = 0
  let m: RegExpExecArray | null
  TOKEN.lastIndex = 0
  while ((m = TOKEN.exec(html))) {
    if (m.index > last) {
      nodes.push(...linkifyText(decodeEntities(html.slice(last, m.index)), key))
      key += 1000 // keep link keys from colliding across segments
    }
    if (m[1] !== undefined) {
      // Anchor: strip any nested tags from the label, then decode entities.
      const label = decodeEntities(m[2].replace(/<[^>]+>/g, ''))
      nodes.push(anchor(decodeEntities(m[1]), label, key++))
    } else {
      nodes.push(<br key={key++} />)
    }
    last = m.index + m[0].length
  }
  if (last < html.length) {
    nodes.push(...linkifyText(decodeEntities(html.slice(last)), key))
  }
  return nodes
}
