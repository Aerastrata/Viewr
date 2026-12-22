import { type NextRequest, NextResponse } from 'next/server'
import { getSearchSuggestions } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

/** Search autocomplete suggestions for the query in ?q. Returns { suggestions:
 * string[] } — an empty array when the query is blank or upstream is unreachable,
 * so the dropdown simply stays hidden. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q') ?? ''
  const suggestions = await getSearchSuggestions(q)
  return NextResponse.json({ suggestions })
}
