import type { Database } from '@/types/database'

type GeneratedRow = Database['public']['Functions']['search_customers']['Returns'][number]

/**
 * One row of the live customer search (`search_customers`).
 * The generated type marks every column as present; these three can be null.
 */
export type SearchRow = Omit<GeneratedRow, 'alt_mobile' | 'last_slip_no' | 'last_order_date'> & {
  alt_mobile: string | null
  last_slip_no: number | null
  last_order_date: string | null
}

/** Rows shown under the search box. */
export const SEARCH_LIMIT = 8

/** Wait this long after the last key before searching. */
export const SEARCH_DEBOUNCE_MS = 200

/** Longer queries are cut: nobody types a 100-letter name. */
export const SEARCH_MAX_LENGTH = 100

/** Where a search row leads: the customer's page with that family member selected. */
export function customerHref(row: Pick<SearchRow, 'account_id' | 'person_id'>): string {
  return `/customers/${row.account_id}?person=${row.person_id}`
}

/** Where a search row leads when picking the customer for a new order. */
export function newOrderHref(row: Pick<SearchRow, 'account_id' | 'person_id'>): string {
  return `/orders/new?account=${row.account_id}&person=${row.person_id}`
}
