import { balanceLabel } from '@/lib/money'
import { formatRupees } from '@/lib/money'
import { cn } from '@/lib/utils'

type Props = { totalPaise: number; paidPaise: number; size?: 'sm' | 'lg' }

export function BalanceBadge({ totalPaise, paidPaise, size = 'sm' }: Props) {
  const b = balanceLabel(totalPaise, paidPaise)
  const text =
    b.kind === 'due' ? `${formatRupees(b.amountPaise)} due` : b.kind === 'refund' ? `Refund due ${formatRupees(b.amountPaise)}` : 'Paid'
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full font-semibold whitespace-nowrap',
        size === 'lg' ? 'px-4 py-1.5 text-lg' : 'px-2.5 py-0.5 text-sm',
        b.kind === 'due' && 'bg-amber-100 text-amber-900',
        b.kind === 'paid' && 'bg-green-100 text-green-800',
        b.kind === 'refund' && 'bg-red-100 text-red-800',
      )}
    >
      {text}
    </span>
  )
}
