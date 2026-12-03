/** One suggestion row, as returned by the search_customers database function. */
export type SearchRow = {
  person_id: string
  account_id: string
  name: string
  mobile: string
  alt_mobile: string | null
  customer_no: number
  last_slip_no: number | null
  last_order_date: string | null
}
