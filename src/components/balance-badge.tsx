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

type Props = { className?: string } & (
  | { totalPaise: number; paidPaise: number }
  /** Total minus paid, when only that is known (negative means a refund is due). */
  | { balancePaise: number }
)

/** What is left to pay on an order: amber while money is due, green when paid, red when the shop owes a refund. */
export function BalanceBadge(props: Props) {
  const [total, paid] = 'balancePaise' in props ? [props.balancePaise, 0] : [props.totalPaise, props.paidPaise]
  // With a total, "Paid" and "Refund due" are real; with no rates yet there is nothing to settle.
  const unpriced = 'totalPaise' in props && isUnpriced(props.totalPaise)
  const { kind } = balanceLabel(total, paid)
  return (
    <span
      className={cn(
        'inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-sm font-semibold whitespace-nowrap tabular-nums',
        TONE[unpriced ? 'unpriced' : kind],
        props.className,
      )}
    >
      {unpriced ? 'Amount not set' : balanceText(total, paid)}
    </span>
  )
}
