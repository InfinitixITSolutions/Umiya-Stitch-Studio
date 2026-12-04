import { STATUS_LABEL, STATUS_TONE, type OrderStatus } from '@/lib/order-status'
import { cn } from '@/lib/utils'

/** Booked, Ready, Delivered or Cancelled, as a small coloured label. */
export function StatusChip({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <span className={cn('inline-flex h-6 items-center rounded-full px-2 text-xs font-semibold', STATUS_TONE[status], className)}>
      {STATUS_LABEL[status]}
    </span>
  )
}
