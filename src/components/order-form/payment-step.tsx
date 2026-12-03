'use client'

import { addDays, format, parseISO } from 'date-fns'
import { MoneyInput } from '@/components/money-input'
import { formatDay } from '@/lib/dates'
import { formatRupees } from '@/lib/money'
import type { OrderInput, PaymentMethod } from '@/lib/order-schema'
import { cn } from '@/lib/utils'

const QUICK_DAYS = [3, 7, 10]
const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'other', label: 'Other' },
]

export const plusDays = (iso: string, days: number) => format(addDays(parseISO(iso), days), 'yyyy-MM-dd')

type Props = {
  form: OrderInput
  mode: 'new' | 'edit'
  totals: { itemsPaise: number; totalPaise: number; balancePaise: number }
  onChange: (patch: Partial<OrderInput>) => void
}

const chip = (on: boolean) =>
  cn('h-11 flex-1 rounded-full border px-3 text-base font-medium', on ? 'border-slate-800 bg-slate-800 text-white' : 'bg-background')

export function PaymentStep({ form, mode, totals, onChange }: Props) {
  const discount = form.adjustmentPaise < 0
  const dateInput = 'h-12 w-full rounded-lg border bg-background px-3 text-base outline-none focus:ring-2 focus:ring-slate-700'

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="booking-date" className="text-base font-medium">Booking date</label>
          <input id="booking-date" type="date" value={form.bookingDate} className={dateInput}
            onChange={(e) => onChange({ bookingDate: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="delivery-date" className="text-base font-medium">Delivery date</label>
          <div className="flex gap-2">
            {QUICK_DAYS.map((d) => {
              const iso = plusDays(form.bookingDate, d)
              return (
                <button key={d} type="button" aria-pressed={form.deliveryDate === iso} className={chip(form.deliveryDate === iso)}
                  onClick={() => onChange({ deliveryDate: iso })}>
                  {`+${d} days`}
                </button>
              )
            })}
          </div>
          <input id="delivery-date" type="date" value={form.deliveryDate} min={form.bookingDate} className={dateInput}
            onChange={(e) => onChange({ deliveryDate: e.target.value })} />
          {form.deliveryDate && <p className="text-sm text-muted-foreground">{`Ready on ${formatDay(form.deliveryDate)}`}</p>}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex gap-2">
          <button type="button" aria-pressed={discount} className={chip(discount)}
            onClick={() => onChange({ adjustmentPaise: -Math.abs(form.adjustmentPaise) })}>Discount</button>
          <button type="button" aria-pressed={!discount} className={chip(!discount)}
            onClick={() => onChange({ adjustmentPaise: Math.abs(form.adjustmentPaise) })}>Extra charge</button>
        </div>
        <MoneyInput label={discount ? 'Discount' : 'Extra charge'} valuePaise={Math.abs(form.adjustmentPaise) || null}
          onChange={(p) => onChange({ adjustmentPaise: (discount ? -1 : 1) * (p ?? 0) })} />
      </section>

      {mode === 'new' && (
        <section className="space-y-2">
          <MoneyInput label="Advance paid" valuePaise={form.advancePaise || null}
            onChange={(p) => onChange({ advancePaise: p ?? 0 })} />
          <div className="flex gap-2">
            {METHODS.map((m) => (
              <button key={m.value} type="button" aria-pressed={form.advanceMethod === m.value} className={chip(form.advanceMethod === m.value)}
                onClick={() => onChange({ advanceMethod: m.value })}>{m.label}</button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-1.5">
        <label htmlFor="order-notes" className="text-base font-medium">Notes</label>
        <textarea id="order-notes" rows={2} value={form.notes} placeholder="Anything the karigar should know"
          className="w-full rounded-lg border bg-background px-3 py-2 text-base outline-none focus:ring-2 focus:ring-slate-700"
          onChange={(e) => onChange({ notes: e.target.value })} />
      </section>

      <section className="space-y-1 rounded-xl bg-muted p-4 text-base tabular-nums">
        <Row label="Items" value={formatRupees(totals.itemsPaise)} />
        {form.adjustmentPaise !== 0 && (
          <Row label={discount ? 'Discount' : 'Extra charge'} value={`${discount ? '−' : '+'}${formatRupees(Math.abs(form.adjustmentPaise))}`} />
        )}
        <Row label="Total" value={formatRupees(totals.totalPaise)} strong />
        {mode === 'new' && <Row label="Advance" value={`−${formatRupees(form.advancePaise)}`} />}
        {mode === 'new' && <Row label="Remaining" value={formatRupees(totals.balancePaise)} strong />}
      </section>
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between', strong && 'text-lg font-bold')}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}
