import { NextRequest, NextResponse } from 'next/server'
import { COOKIE } from '@/lib/profile-constants'

const TV_UA_PATTERN = /Android TV|BRAVIA|SmartTV|HbbTV|Tizen|WebOS|SMART-TV/i

// Once an instance has been configured it never reverts, so cache that fact in
// the worker to avoid re-checking on every unauthenticated request. (The edge
// runtime can't reach the Postgres pool directly, so we ask a Node route.)
let configuredCache = false

async function isInstanceConfigured(req: NextRequest): Promise<boolean> {
  if (configuredCache) return true
  try {
    const res = await fetch(new URL('/api/setup/status', req.url), { cache: 'no-store' })
    if (!res.ok) return false
    const { configured } = (await res.json()) as { configured: boolean }
    if (configured) configuredCache = true
    return configured
  } catch {
    // If the status check fails, don't trap the user on /setup — let the
    // existing auth gate run.
    return true
  }
}

export async function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl

  // Don't gate or redirect API routes.
  if (pathname.startsWith('/api')) {
    return NextResponse.next()
  }

  // The Flutter web client (served from public/app) does its own bearer-token
  // auth in-app and handles its own routing/TV surface — never apply the
  // cookie-based page gate to its assets or entry.
  if (pathname === '/app' || pathname.startsWith('/app/')) {
    return NextResponse.next()
  }

  const authed = Boolean(req.cookies.get(COOKIE)?.value)
  const isLogin = pathname === '/login'
  const isSetup = pathname === '/setup'

  // Setup gate: a brand-new instance has no backend URL configured yet. Send anyone who
  // isn't logged in (you can't log in before setup) to /setup first. Once
  // configured, /setup is off-limits and we fall through to the auth gate.
  if (!authed) {
    const configured = await isInstanceConfigured(req)
    if (!configured && !isSetup) {
      const url = req.nextUrl.clone()
      url.pathname = '/setup'
      return NextResponse.redirect(url)
    }
    if (configured && isSetup) {
      const url = req.nextUrl.clone()
      url.pathname = '/login'
      return NextResponse.redirect(url)
    }
  } else if (isSetup) {
    const url = req.nextUrl.clone()
    url.pathname = '/'
    return NextResponse.redirect(url)
  }

  // Auth gate: every page requires an active profile cookie. Unauthenticated
  // visitors are sent to /login; authenticated visitors never see /login.
  if (!authed && !isLogin && !isSetup) {
    const url = req.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }
  if (authed && isLogin) {
    const url = req.nextUrl.clone()
    url.pathname = '/'
    return NextResponse.redirect(url)
  }

  // Don't TV-redirect routes already on the TV surface.
  if (pathname.startsWith('/tv')) {
    return NextResponse.next()
  }

  // Redirect to TV surface if ?tv=1 or Android TV user-agent.
  const ua = req.headers.get('user-agent') ?? ''
  const forceTV = searchParams.get('tv') === '1'

  if (forceTV || TV_UA_PATTERN.test(ua)) {
    const tvUrl = req.nextUrl.clone()
    tvUrl.pathname = '/tv' + (pathname === '/' ? '' : pathname)
    return NextResponse.redirect(tvUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)'],
}
