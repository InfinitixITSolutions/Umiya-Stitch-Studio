'use client'

import { ChevronRightIcon, Loader2Icon, SearchIcon, UserPlusIcon, XIcon } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Input } from '@/components/ui/input'
import { formatShortDate } from '@/lib/dates'
import { formatMobile, normalizeMobile } from '@/lib/mobile'
import { classifyQuery } from '@/lib/query'
import { customerHref, newOrderHref, SEARCH_DEBOUNCE_MS, type SearchRow } from '@/lib/search'
import { cn } from '@/lib/utils'

type Answer =
  | { term: string; status: 'done'; results: SearchRow[] }
  | { term: string; status: 'error' | 'signed_out'; results: [] }

type Props = {
  autoFocus?: boolean
  /** Where a customer leads: their page (Home), or a new order for them (the New order button). */
  target?: 'customer' | 'new-order'
}

/**
 * The home screen search. Digits find mobile numbers and slip numbers, letters find
 * names. It waits for a short pause in typing, and drops a request that is no longer
 * needed, so an old answer never replaces a newer one.
 */
export function SearchBox({ autoFocus = false, target = 'customer' }: Props) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)

  const classified = classifyQuery(query)
  const term = classified.kind === 'empty' ? '' : classified.value

  useEffect(() => {
    if (!term) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        if (response.status === 401) {
          setAnswer({ term, status: 'signed_out', results: [] })
          return
        }
        if (!response.ok) throw new Error(`search answered ${response.status}`)
        const body = (await response.json()) as { results: SearchRow[] }
        setAnswer({ term, status: 'done', results: body.results })
      } catch {
        if (!controller.signal.aborted) setAnswer({ term, status: 'error', results: [] })
      }
    }, SEARCH_DEBOUNCE_MS)
    // Typing on (or leaving the page) cancels both the wait and a request in flight.
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [term])

  const current = answer && answer.term === term ? answer : null
  const loading = term !== '' && current === null
  // While the next answer loads, keep showing the last rows instead of flashing an empty list.
  const rows = term === '' ? [] : (current?.results ?? answer?.results ?? [])
  const newMobile = classified.kind === 'digits' ? normalizeMobile(classified.value) : null
  const nothingFound = current?.status === 'done' && current.results.length === 0
  const hrefFor = target === 'new-order' ? newOrderHref : customerHref
  // A customer added while booking goes on to the new order.
  const addHref = (prefill: string) => `/customers/new?${prefill}${target === 'new-order' ? '&then=order' : ''}`

  function submit(event: FormEvent) {
    event.preventDefault()
    if (current?.status === 'done' && current.results[0]) router.push(hrefFor(current.results[0]))
    else if (nothingFound && newMobile) router.push(addHref(`mobile=${newMobile}`))
  }

  function clear() {
    setQuery('')
    inputRef.current?.focus()
  }

  return (
    <div className="grid gap-3">
      <form role="search" onSubmit={submit} className="relative">
        <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          type="search"
          aria-label="Search customers"
          placeholder="Search mobile, name or slip no."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus={autoFocus}
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          className="h-14 pr-12 pl-11 text-lg [&::-webkit-search-cancel-button]:appearance-none"
        />
        {loading ? (
          <Loader2Icon aria-label="Searching" className="absolute top-1/2 right-4 size-5 -translate-y-1/2 animate-spin text-muted-foreground" />
        ) : (
          query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={clear}
              className="absolute top-1/2 right-1 flex size-12 -translate-y-1/2 items-center justify-center rounded-xl text-muted-foreground active:bg-muted"
            >
              <XIcon aria-hidden className="size-5" />
            </button>
          )
        )}
      </form>

      {rows.length > 0 && (
        <ul aria-label="Search results" className={cn('divide-y overflow-hidden rounded-xl border bg-card', loading && 'opacity-60')}>
          {rows.map((row) => (
            <li key={row.person_id}>
              <ResultRow row={row} href={hrefFor(row)} digits={classified.kind === 'digits' ? classified.value : null} />
            </li>
          ))}
        </ul>
      )}

      {nothingFound && newMobile && (
        <Link
          href={addHref(`mobile=${newMobile}`)}
          className="flex items-center gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-4 py-4 font-semibold text-primary active:bg-primary/10"
        >
          <UserPlusIcon aria-hidden className="size-5 shrink-0" />
          {`Add new customer with ${formatMobile(newMobile)}`}
        </Link>
      )}

      {nothingFound && classified.kind === 'text' && (
        <div className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3">
          <p className="min-w-0 text-muted-foreground">{`No customer named '${classified.value}'.`}</p>
          <Link
            href={addHref(`name=${encodeURIComponent(classified.value)}`)}
            className="shrink-0 rounded-lg px-2 py-2 font-semibold text-primary active:bg-primary/10"
          >
            Add new
          </Link>
        </div>
      )}

      {nothingFound && classified.kind === 'digits' && !newMobile && (
        <p className="px-1 text-muted-foreground">{`No customer or slip matches ${classified.value}.`}</p>
      )}

      {current?.status === 'error' && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 font-medium text-destructive">
          Could not search. Check internet and try again.
        </p>
      )}

      {current?.status === 'signed_out' && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 font-medium text-destructive">
          You were logged out.{' '}
          <a href="/login" className="underline">
            Log in again
          </a>
        </p>
      )}
    </div>
  )
}

function ResultRow({ row, href, digits }: { row: SearchRow; href: string; digits: string | null }) {
  // Show the second mobile when that is the number that matched.
  const viaAlt = digits !== null && row.alt_mobile?.includes(digits) && !row.mobile.includes(digits)
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 active:bg-muted">
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-semibold">{row.name}</p>
        <p className="text-sm text-muted-foreground tabular-nums">{`${formatMobile(row.mobile)} · #${row.customer_no}`}</p>
        {viaAlt && row.alt_mobile && (
          <p className="text-sm text-muted-foreground tabular-nums">{`Also ${formatMobile(row.alt_mobile)}`}</p>
        )}
        {row.last_slip_no !== null && row.last_order_date && (
          <p className="text-sm text-muted-foreground tabular-nums">
            {`Last: #${row.last_slip_no} · ${formatShortDate(row.last_order_date)}`}
          </p>
        )}
      </div>
      <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}
