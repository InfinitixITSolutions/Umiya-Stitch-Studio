'use client'

import { MinusIcon, PlusIcon } from 'lucide-react'
import type { Ref } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { MoneyInput } from '@/components/money-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { addDaysIso, formatDay, relativeDay } from '@/lib/dates'
import { balanceLabel, formatRupees, isUnpriced } from '@/lib/money'
import { signedAdjustment, type FormErrors, type OrderDraft } from '@/lib/order-draft'
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type OrderTotals, type PricingMode } from '@/lib/order-schema'
import { cn } from '@/lib/utils'
import { TailorPicker, type OrderTailor } from './tailor-picker'

/** Quick picks for the delivery date, counted from the booking date. */
const DELIVERY_DAYS = [3, 7, 10]

export type SummaryLine = { key: string; label: string; amountPaise: number }

type Props = {
  formId: string
  headingRef: Ref<HTMLHeadingElement>
  mode: 'new' | 'edit'
  /** Each item has its rate (discount or extra on top), or the whole order has one amount typed here. */
  pricing: PricingMode
  draft: OrderDraft
  /** The shop's tailors, for the Tailor chips. */
  tailors: OrderTailor[]
  today: string
  lines: SummaryLine[]
  totals: OrderTotals
  /** The advance being typed (new order), or what was already paid (editing). */
  paidPaise: number
  errors: FormErrors
  onChange: (patch: Partial<OrderDraft>) => void
}

/** Step 3: booking and delivery dates, the tailor, the order total (or a discount or extra charge), the advance, notes and the summary. */
export function PaymentStep({ formId, headingRef, mode, pricing, draft, tailors, today, lines, totals, paidPaise, errors, onChange }: Props) {
  const booking = draft.bookingDate || today
  const ids = {
    booking: `${formId}-booking`,
    delivery: `${formId}-delivery`,
    total: `${formId}-total`,
    adjustment: `${formId}-adjustment`,
    advance: `${formId}-advance`,
    notes: `${formId}-notes`,
  }
  const oneTotal = pricing === 'total'
  const adjustment = oneTotal ? 0 : signedAdjustment(draft)
  const unpriced = isUnpriced(totals.totalPaise)
  const balance = balanceLabel(totals.totalPaise, paidPaise)

  return (
    <div className="grid gap-6">
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        Dates and payment
      </h2>

      <div className="grid gap-1.5">
        <Label htmlFor={ids.booking} className="text-base">
          Booking date
        </Label>
        <Input
          id={ids.booking}
          type="date"
          value={booking}
          // Today is kept as "today", so an order finished tomorrow is booked tomorrow.
          onChange={(event) => onChange({ bookingDate: event.target.value === today ? '' : event.target.value })}
          aria-invalid={errors.bookingDate ? true : undefined}
          className="text-lg"
        />
        {errors.bookingDate && <p className="text-sm font-medium text-destructive">{errors.bookingDate}</p>}
      </div>

      <div className="grid gap-2">
        <Label htmlFor={ids.delivery} className="text-base">
          Delivery date
        </Label>
        <div className="flex flex-wrap gap-2">
          {DELIVERY_DAYS.map((days) => {
            const date = addDaysIso(booking, days)
            return (
              <ChoiceChip key={days} pressed={draft.deliveryDate === date} onClick={() => onChange({ deliveryDate: date })}>
                {`+${days} days`}
              </ChoiceChip>
            )
          })}
        </div>
        <Input
          id={ids.delivery}
          type="date"
          min={booking}
          value={draft.deliveryDate}
          onChange={(event) => onChange({ deliveryDate: event.target.value })}
          aria-invalid={errors.deliveryDate ? true : undefined}
          aria-describedby={`${ids.delivery}-note`}
          className="text-lg"
        />
        <p id={`${ids.delivery}-note`} className={cn('text-sm', errors.deliveryDate ? 'font-medium text-destructive' : 'text-muted-foreground')}>
          {errors.deliveryDate ??
            (draft.deliveryDate ? `${formatDay(draft.deliveryDate)} · ${relativeDay(draft.deliveryDate, today)}` : 'Tap a quick pick or choose a date.')}
        </p>
      </div>

      <TailorPicker
        formId={formId}
        tailors={tailors}
        tailorId={draft.tailorId}
        other={draft.tailorOther}
        error={errors.tailorName}
        onChange={onChange}
      />

      {oneTotal ? (
        <MoneyInput
          id={ids.total}
          label="Order total"
          valuePaise={draft.totalPaise}
          onChange={(totalPaise) => onChange({ totalPaise })}
          error={errors.fixedTotalPaise}
        />
      ) : (
        <div className="grid gap-2">
          <p id={`${formId}-adjustment-kind`} className="text-base font-medium">
            Discount or extra <span className="font-normal text-muted-foreground">(optional)</span>
          </p>
          {/* A plain switch for which way the amount goes: nothing is taken off until an amount is typed. */}
          <div role="group" aria-labelledby={`${formId}-adjustment-kind`} className="flex w-fit gap-1 rounded-xl bg-muted p-1">
            {(['discount', 'extra'] as const).map((kind) => {
              const on = draft.adjustment === kind
              const Icon = kind === 'discount' ? MinusIcon : PlusIcon
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ adjustment: kind })}
                  className={cn(
                    'flex h-11 items-center gap-1.5 rounded-lg px-4 text-base font-medium transition-colors',
                    on ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                  {kind === 'discount' ? 'Discount' : 'Extra'}
                </button>
              )
            })}
          </div>
          <MoneyInput
            id={ids.adjustment}
            label={draft.adjustment === 'discount' ? 'Discount amount' : 'Extra amount'}
            valuePaise={draft.adjustmentPaise}
            onChange={(adjustmentPaise) => onChange({ adjustmentPaise })}
            error={errors.adjustmentPaise}
          />
        </div>
      )}

      {mode === 'new' && (
        <div className="grid gap-2">
          <MoneyInput
            id={ids.advance}
            label="Advance paid"
            valuePaise={draft.advancePaise}
            onChange={(advancePaise) => onChange({ advancePaise })}
            error={errors.advancePaise}
          />
          <div role="group" aria-label="Paid by" className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.map((method) => (
              <ChoiceChip key={method} pressed={draft.advanceMethod === method} onClick={() => onChange({ advanceMethod: method })}>
                {PAYMENT_METHOD_LABEL[method]}
              </ChoiceChip>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor={ids.notes} className="text-base">
          Notes <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id={ids.notes}
          rows={3}
          maxLength={500}
          placeholder="e.g. Wedding on 12 Dec"
          value={draft.notes}
          onChange={(event) => onChange({ notes: event.target.value })}
          aria-invalid={errors.notes ? true : undefined}
          className="text-lg"
        />
        {errors.notes && <p className="text-sm font-medium text-destructive">{errors.notes}</p>}
      </div>

      <section aria-label="Summary" className="overflow-hidden rounded-xl border bg-card">
        <dl className="divide-y">
          {!oneTotal && lines.map((line) => (
            <SummaryRow key={line.key} label={line.label} value={formatRupees(line.amountPaise)} />
          ))}
          {adjustment !== 0 && (
            <SummaryRow
              label={adjustment < 0 ? 'Discount' : 'Extra'}
              value={`${adjustment < 0 ? '−' : '+'}${formatRupees(Math.abs(adjustment))}`}
            />
          )}
          <SummaryRow strong label="Total" value={unpriced ? 'Not set yet' : formatRupees(totals.totalPaise)} />
          <SummaryRow label={mode === 'edit' ? 'Paid so far' : 'Advance'} value={formatRupees(paidPaise)} />
          {!unpriced && (
            <SummaryRow
              strong
              label={balance.kind === 'refund' ? 'Refund due' : 'Remaining'}
              value={formatRupees(balance.amountPaise)}
            />
          )}
        </dl>
      </section>
    </div>
  )
}

function SummaryRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 px-4 py-2.5', strong && 'bg-muted/40')}>
      <dt className={cn('min-w-0', strong ? 'font-semibold' : 'text-muted-foreground')}>{label}</dt>
      <dd className={cn('shrink-0 tabular-nums', strong && 'text-lg font-semibold')}>{value}</dd>
    </div>
  )
}
