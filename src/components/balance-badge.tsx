import { balanceLabel, formatRupees } from '@/lib/money'
import { cn } from '@/lib/utils'

const TONE = {
  due: 'bg-amber-100 text-amber-900',
  paid: 'bg-green-100 text-green-800',
  refund: 'bg-red-100 text-red-800',
} as const

/** "₹600 due", "Paid" or "Refund due ₹200". */
export function balanceText(totalPaise: number, paidPaise: number): string {
  const balance = balanceLabel(totalPaise, paidPaise)
  if (balance.kind === 'due') return `${formatRupees(balance.amountPaise)} due`
  if (balance.kind === 'refund') return `Refund due ${formatRupees(balance.amountPaise)}`
  return 'Paid'
}

/** What is left to pay on an order: amber while money is due, green when paid, red when the shop owes a refund. */
export function BalanceBadge({ totalPaise, paidPaise, className }: { totalPaise: number; paidPaise: number; className?: string }) {
  const { kind } = balanceLabel(totalPaise, paidPaise)
  return (
    <span
      className={cn(
        'inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-sm font-semibold whitespace-nowrap tabular-nums',
        TONE[kind],
        className,
      )}
    >
      {balanceText(totalPaise, paidPaise)}
    </span>
  )
}
