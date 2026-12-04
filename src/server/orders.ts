import 'server-only'
import type { DB } from '@/server/supabase'

export type DueOrder = {
  orderId: string
  slipNo: number
  accountId: string
  mobile: string
  names: string[]
  deliveryDate: string
  status: 'booked' | 'ready'
  balancePaise: number
}

/** Orders not yet delivered or cancelled, soonest delivery first. */
export async function listDueOrders(db: DB): Promise<DueOrder[]> {
  const { data, error } = await db
    .from('due_orders')
    .select('order_id, slip_no, account_id, mobile, names, delivery_date, status, balance_paise')
    .order('delivery_date')
    .order('slip_no')
  if (error) throw new Error(`Could not load due orders: ${error.message}`)

  return data.map((row) => ({
    orderId: row.order_id,
    slipNo: row.slip_no,
    accountId: row.account_id,
    mobile: row.mobile,
    names: row.names ?? [],
    deliveryDate: row.delivery_date,
    status: row.status === 'ready' ? 'ready' : 'booked',
    balancePaise: row.balance_paise ?? 0,
  }))
}
