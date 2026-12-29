import { balanceLabel, formatRupees, isUnpriced } from '@/lib/money'
import { cn } from '@/lib/utils'

const TONE = {
  due: 'bg-amber-100 text-amber-900',
  paid: 'bg-green-100 text-green-800',
  refund: 'bg-red-100 text-red-800',
  unpriced: 'bg-muted text-muted-foreground',
} as const

/** "₹600 due", "Paid" or "Refund due ₹200". */
export function balanceText(totalPaise: number, paidPaise: number): string {
  const balance = balanceLabel(totalPaise, paidPaise)
  if (balance.kind === 'due') return `${formatRupees(balance.amountPaise)} due`
  if (balance.kind === 'refund') return `Refund due ${formatRupees(balance.amountPaise)}`
  return 'Paid'
}

type Props = { className?: string; totalPaise: number; paidPaise: number }

/**
 * What is left to pay on an order: amber while money is due, green when paid, red when the shop owes a refund.
 * It takes the total and not only the balance: with no price yet, a balance of 0 does not mean "Paid".
 */
export function BalanceBadge({ totalPaise, paidPaise, className }: Props) {
  const unpriced = isUnpriced(totalPaise)
  const { kind } = balanceLabel(totalPaise, paidPaise)
  return (
    <span
      className={cn(
        'inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-sm font-semibold whitespace-nowrap tabular-nums',
        TONE[unpriced ? 'unpriced' : kind],
        className,
      )}
    >
      {unpriced ? 'Amount not set' : balanceText(totalPaise, paidPaise)}
    </span>
  )
}
