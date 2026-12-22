/**
 * Setup/auth bootstrap state for the middleware gate and the login screen.
 * GET → { configured, hasAccount }.
 */
import { NextResponse } from 'next/server'
import { isConfigured, hasAnyAccount } from '@/lib/app-config'

export const dynamic = 'force-dynamic'

export async function GET() {
  const [configured, hasAccount] = await Promise.all([isConfigured(), hasAnyAccount()])
  return NextResponse.json(
    { configured, hasAccount },
    { headers: { 'cache-control': 'no-store' } },
  )
}
