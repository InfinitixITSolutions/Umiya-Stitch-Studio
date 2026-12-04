import { NextResponse, type NextRequest } from 'next/server'
import { classifyQuery } from '@/lib/query'
import { SEARCH_LIMIT, SEARCH_MAX_LENGTH, type SearchRow } from '@/lib/search'
import { createClient, getUserId } from '@/server/supabase'

// Answers hold customer names and numbers: never stored by a browser or proxy cache.
const NO_STORE = { 'Cache-Control': 'private, no-store' }

/**
 * Live search for the home screen: GET /api/search?q=… → { results: SearchRow[] }.
 * Digits match mobile numbers and slip numbers; letters match names.
 */
export async function GET(request: NextRequest) {
  const db = await createClient()
  if (!(await getUserId(db))) {
    return NextResponse.json({ error: 'signed_out' }, { status: 401, headers: NO_STORE })
  }

  const raw = (request.nextUrl.searchParams.get('q') ?? '').slice(0, SEARCH_MAX_LENGTH)
  const query = classifyQuery(raw)
  if (query.kind === 'empty') return NextResponse.json({ results: [] }, { headers: NO_STORE })

  const { data, error } = await db.rpc('search_customers', {
    p_kind: query.kind,
    p_value: query.value,
    p_limit: SEARCH_LIMIT,
  })
  if (error) {
    console.error('search_customers failed:', error.message)
    return NextResponse.json({ error: 'search_failed' }, { status: 500, headers: NO_STORE })
  }

  const results: SearchRow[] = data
  return NextResponse.json({ results }, { headers: NO_STORE })
}
