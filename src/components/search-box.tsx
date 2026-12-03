'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Search, UserPlus } from 'lucide-react'
import { formatDay } from '@/lib/dates'
import { formatMobile, normalizeMobile } from '@/lib/mobile'
import { classifyQuery } from '@/lib/query'
import type { SearchRow } from '@/lib/search'

const DEBOUNCE_MS = 200

type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; query: string; results: SearchRow[] }
  | { status: 'error' }

/** Live customer search: digits match mobile / slip no., letters match names. */
export function SearchBox({ autoFocus = false }: { autoFocus?: boolean }) {
  const [text, setText] = useState('')
  const [state, setState] = useState<State>({ status: 'idle' })
  const inflight = useRef<AbortController | null>(null)

  useEffect(() => {
    const q = classifyQuery(text)
    if (q.kind === 'empty') {
      inflight.current?.abort()
      return
    }
    const timer = setTimeout(async () => {
      inflight.current?.abort()
      const controller = new AbortController()
      inflight.current = controller
      setState({ status: 'loading' })
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(text.trim())}`, { signal: controller.signal })
        if (!res.ok) throw new Error(`search ${res.status}`)
        const body = (await res.json()) as { results: SearchRow[] }
        if (!controller.signal.aborted) setState({ status: 'done', query: text.trim(), results: body.results })
      } catch {
        if (!controller.signal.aborted) setState({ status: 'error' })
      }
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [text])

  useEffect(() => () => inflight.current?.abort(), [])

  // An empty box shows nothing, whatever the last search returned.
  const shown: State = classifyQuery(text).kind === 'empty' ? { status: 'idle' } : state

  return (
    <div className="space-y-2">
      <div className="flex h-14 items-center gap-2 rounded-xl border bg-background px-3 shadow-sm focus-within:ring-2 focus-within:ring-slate-700">
        <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={text}
          autoFocus={autoFocus}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Search mobile, name or slip no."
          aria-label="Search customers"
          className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none"
          onChange={(e) => setText(e.target.value)}
        />
        {shown.status === 'loading' && <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Searching" />}
      </div>
      <Suggestions state={shown} />
    </div>
  )
}

function Suggestions({ state }: { state: State }) {
  if (state.status === 'error')
    return <p className="px-1 text-sm text-destructive">Couldn&apos;t search. Check internet and try again.</p>
  if (state.status !== 'done') return null

  if (state.results.length === 0) {
    const q = classifyQuery(state.query)
    const mobile = q.kind === 'digits' ? normalizeMobile(q.value) : null
    if (mobile)
      return (
        <Link
          href={`/customers/new?mobile=${mobile}`}
          className="flex min-h-14 items-center gap-3 rounded-xl border border-dashed bg-background px-4 text-base font-medium text-primary"
        >
          <UserPlus className="size-5 shrink-0" aria-hidden />
          {`Add new customer with ${formatMobile(mobile)}`}
        </Link>
      )
    if (q.kind === 'text')
      return (
        <p className="px-1 text-base">
          {`No customer named '${state.query}'.`}{' '}
          <Link href={`/customers/new?name=${encodeURIComponent(state.query)}`} className="font-semibold text-primary underline">
            Add new
          </Link>
        </p>
      )
    return <p className="px-1 text-base text-muted-foreground">No customer or slip found.</p>
  }

  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-background">
      {state.results.map((r) => (
        <li key={r.person_id}>
          <Link href={`/customers/${r.account_id}?person=${r.person_id}`} className="block px-4 py-3 active:bg-muted">
            <span className="block text-base font-semibold">{r.name}</span>
            <span className="block text-sm text-muted-foreground">{`${formatMobile(r.mobile)} · #${r.customer_no}`}</span>
            {r.last_slip_no != null && r.last_order_date && (
              <span className="block text-sm text-muted-foreground">{`Last: #${r.last_slip_no} · ${formatDay(r.last_order_date)}`}</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}
