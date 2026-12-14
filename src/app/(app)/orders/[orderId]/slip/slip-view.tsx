'use client'

import { PrinterIcon, Share2Icon } from 'lucide-react'
import { useId, useRef, useState, useTransition, type Ref } from 'react'
import { toast } from 'sonner'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import { formatFullDay } from '@/lib/dates'
import { displayValue, summarizeSnapshot } from '@/lib/measurement-values'
import { formatMobile } from '@/lib/mobile'
import { formatRupees, isUnpriced } from '@/lib/money'
import { shareSlip } from '@/lib/share-slip'
import { cn } from '@/lib/utils'
import type { OrderDetail, OrderItemDetail } from '@/server/orders'
import type { SlipSettings } from '@/server/settings'

type Props = { order: OrderDetail; shop: SlipSettings }

const measurementsOf = (item: OrderItemDetail) => (item.snapshot ? summarizeSnapshot(item.snapshot) : '')

/**
 * The order as a paper slip, with Print and Share above it (each only when it is on in
 * Settings). "Include measurements" adds them to the bill as one line per item; the
 * Measurements tab is a sheet of its own, with every measurement large, for the karigar.
 */
export function SlipView({ order, shop }: Props) {
  const checkboxId = useId()
  const slipRef = useRef<HTMLElement>(null)
  const [withMeasurements, setWithMeasurements] = useState(false)
  const [view, setView] = useState<'bill' | 'measurements'>('bill')
  const [sharing, startShare] = useTransition()
  const hasMeasurements = order.items.some((item) => measurementsOf(item) !== '')

  function share() {
    const node = slipRef.current
    if (!node) return
    startShare(async () => {
      try {
        const how = await shareSlip(node, order.slipNo)
        if (how === 'downloaded') toast.success(`Slip #${order.slipNo} saved as a picture`)
      } catch (error) {
        // Closing the share sheet is not a failure.
        if (error instanceof DOMException && error.name === 'AbortError') return
        toast.error('Could not share the slip. Try again.')
      }
    })
  }

  return (
    <>
      {/* Printed on A5, the size of the paper slip book. */}
      <style>{'@page { size: A5; margin: 8mm; }'}</style>
      <div className="grid gap-3 print:hidden">
        {hasMeasurements && (
          <div role="group" aria-label="What to print" className="flex gap-1 rounded-xl bg-muted p-1">
            {(['bill', 'measurements'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={view === kind}
                onClick={() => setView(kind)}
                className={cn(
                  'h-11 flex-1 rounded-lg text-base font-medium transition-colors',
                  view === kind ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                )}
              >
                {kind === 'bill' ? 'Bill' : 'Measurements'}
              </button>
            ))}
          </div>
        )}
        {hasMeasurements && view === 'bill' && (
          <label htmlFor={checkboxId} className="flex min-h-12 items-center gap-3 rounded-xl border bg-card px-4 text-base font-medium">
            <input
              id={checkboxId}
              type="checkbox"
              checked={withMeasurements}
              onChange={(event) => setWithMeasurements(event.target.checked)}
              className="size-5 accent-primary"
            />
            Include measurements
          </label>
        )}
        <div className={cn('grid gap-2', shop.printEnabled && shop.shareEnabled && 'grid-cols-2')}>
          {shop.printEnabled && (
            <Button type="button" size="lg" onClick={() => window.print()}>
              <PrinterIcon aria-hidden />
              Print
            </Button>
          )}
          {shop.shareEnabled && (
            <SubmitButton
              type="button"
              size="lg"
              variant={shop.printEnabled ? 'outline' : 'default'}
              pending={sharing}
              onPress={share}
            >
              <Share2Icon aria-hidden />
              Share
            </SubmitButton>
          )}
        </div>
      </div>
      {hasMeasurements && view === 'measurements' ? (
        <MeasurementSheet ref={slipRef} order={order} shop={shop} />
      ) : (
        <SlipPaper ref={slipRef} order={order} shop={shop} withMeasurements={withMeasurements} />
      )}
    </>
  )
}

function SlipPaper({ ref, order, shop, withMeasurements }: Props & { ref: Ref<HTMLElement>; withMeasurements: boolean }) {
  const names = [...new Set(order.items.map((item) => item.personName))]
  const severalPeople = names.length > 1
  // With one total for the whole order, the slip shows no rate or amount on the items.
  const priced = order.fixedTotalPaise === null

  return (
    <section
      ref={ref}
      aria-label="Slip"
      className="grid gap-4 rounded-xl border bg-white px-4 py-5 text-[15px] leading-snug text-black print:rounded-none print:border-0 print:p-0"
    >
      <header className="grid justify-items-center gap-0.5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small saved picture (data URL), nothing to optimise */}
        {shop.logo && <img src={shop.logo} alt="" className="mb-1 max-h-16 w-auto max-w-40 object-contain" />}
        <p className="text-xl font-bold wrap-anywhere">{shop.name}</p>
        {shop.address && <p className="text-sm wrap-anywhere whitespace-pre-line">{shop.address}</p>}
        {shop.phone && <p className="text-sm tabular-nums">{shop.phone}</p>}
      </header>

      <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-y border-black/30 py-3">
        <p className="text-lg font-bold tabular-nums">{`Slip #${order.slipNo}`}</p>
        <p className="text-right text-sm">
          Booked <span className="font-semibold whitespace-nowrap">{formatFullDay(order.bookingDate)}</span>
        </p>
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{names.join(', ')}</p>
          <p className="text-sm tabular-nums">{formatMobile(order.mobile)}</p>
        </div>
        <p className="text-right text-sm">
          Delivery <span className="font-semibold whitespace-nowrap">{formatFullDay(order.deliveryDate)}</span>
        </p>
      </div>

      {order.status === 'cancelled' && <p className="text-center text-lg font-bold tracking-widest">CANCELLED</p>}

      <table className="w-full table-fixed border-collapse text-left tabular-nums">
        <thead>
          <tr className="border-b border-black/30 text-sm">
            <th className="py-1 font-semibold">Item</th>
            <th className="w-10 py-1 text-right font-semibold">Qty</th>
            {priced && <th className="w-[4.75rem] py-1 text-right font-semibold">Rate</th>}
            {priced && <th className="w-[5.5rem] py-1 text-right font-semibold">Amount</th>}
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => {
            const measurements = withMeasurements ? measurementsOf(item) : ''
            return (
              <ItemRows key={item.id} item={item} priced={priced} showPerson={severalPeople} measurements={measurements} />
            )
          })}
        </tbody>
      </table>

      {/* Pushed right by the row, not by an auto margin: the shared picture keeps it that way. */}
      <div className="flex justify-end">
        <dl className="grid w-full max-w-64 gap-1 tabular-nums">
          {priced && order.adjustmentPaise !== 0 && (
            <>
              <Line label="Items" value={formatRupees(order.itemsPaise)} />
              <Line
                label={order.adjustmentPaise < 0 ? 'Discount' : 'Extra'}
                value={order.adjustmentPaise < 0 ? `−${formatRupees(-order.adjustmentPaise)}` : formatRupees(order.adjustmentPaise)}
              />
            </>
          )}
          <Line label="Total" value={isUnpriced(order.totalPaise) ? 'To be confirmed' : formatRupees(order.totalPaise)} strong />
          <Line label="Paid" value={formatRupees(order.paidPaise)} />
          {!isUnpriced(order.totalPaise) && order.balancePaise > 0 && <Line label="Remaining" value={formatRupees(order.balancePaise)} big />}
          {!isUnpriced(order.totalPaise) && order.balancePaise < 0 && <Line label="Refund due" value={formatRupees(-order.balancePaise)} big />}
          {!isUnpriced(order.totalPaise) && order.balancePaise === 0 && <Line label="Paid in full" value="" big />}
        </dl>
      </div>

      {order.notes && (
        <p className="border-t border-black/30 pt-3 text-sm wrap-anywhere whitespace-pre-line">
          <span className="font-semibold">Notes: </span>
          {order.notes}
        </p>
      )}
    </section>
  )
}

/** The measurements of every piece, large and one block per piece: what the karigar cuts and stitches from. */
function MeasurementSheet({ ref, order, shop }: Props & { ref: Ref<HTMLElement> }) {
  const names = [...new Set(order.items.map((item) => item.personName))]
  const pieces = order.items.flatMap((item) => {
    const fields = (item.snapshot?.fields ?? []).flatMap((field) => {
      const shown = displayValue(field.type, field.value)
      return shown ? [{ id: field.id, label: field.label, shown }] : []
    })
    return fields.length > 0 ? [{ item, fields }] : []
  })

  return (
    <section
      ref={ref}
      aria-label="Measurement sheet"
      className="grid gap-4 rounded-xl border bg-white px-4 py-5 text-[15px] leading-snug text-black print:rounded-none print:border-0 print:p-0"
    >
      <header className="grid justify-items-center gap-0.5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small saved picture (data URL), nothing to optimise */}
        {shop.logo && <img src={shop.logo} alt="" className="mb-1 max-h-12 w-auto max-w-32 object-contain" />}
        <p className="text-xl font-bold wrap-anywhere">{shop.name}</p>
        {shop.address && <p className="text-sm wrap-anywhere whitespace-pre-line">{shop.address}</p>}
        {shop.phone && <p className="text-sm tabular-nums">{shop.phone}</p>}
        <p className="mt-1 text-sm font-semibold tracking-wide uppercase">Measurements</p>
      </header>

      <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-y border-black/30 py-3">
        <p className="text-lg font-bold tabular-nums">{`Slip #${order.slipNo}`}</p>
        <p className="text-right text-sm">
          Delivery <span className="font-semibold whitespace-nowrap">{formatFullDay(order.deliveryDate)}</span>
        </p>
        <div className="col-span-2 min-w-0">
          <p className="font-semibold wrap-anywhere">{names.join(', ')}</p>
          <p className="text-sm tabular-nums">{formatMobile(order.mobile)}</p>
        </div>
      </div>

      {order.status === 'cancelled' && <p className="text-center text-lg font-bold tracking-widest">CANCELLED</p>}

      {pieces.map(({ item, fields }) => (
        <div key={item.id} className="grid gap-2 break-inside-avoid border-b border-black/20 pb-3 last:border-b-0">
          <p className="text-lg font-bold wrap-anywhere">
            {item.name}
            {item.qty > 1 && <span className="tabular-nums">{` ×${item.qty}`}</span>}
            {names.length > 1 && <span className="font-semibold">{` · ${item.personName}`}</span>}
          </p>
          <dl className="grid grid-cols-3 gap-x-3 gap-y-2.5">
            {fields.map((field) => (
              <div key={field.id} className="min-w-0">
                <dt className="text-xs wrap-anywhere">{field.label}</dt>
                <dd className="text-xl font-bold wrap-anywhere tabular-nums">{field.shown}</dd>
              </div>
            ))}
          </dl>
          {item.notes && <p className="text-sm wrap-anywhere">{item.notes}</p>}
        </div>
      ))}

      {order.notes && (
        <p className="border-t border-black/30 pt-3 text-sm wrap-anywhere whitespace-pre-line">
          <span className="font-semibold">Notes: </span>
          {order.notes}
        </p>
      )}
    </section>
  )
}

function ItemRows({
  item,
  priced,
  showPerson,
  measurements,
}: {
  item: OrderItemDetail
  priced: boolean
  showPerson: boolean
  measurements: string
}) {
  const details = [showPerson && item.personName, item.notes].filter(Boolean).join(' · ')
  return (
    <>
      <tr className={cn('align-top', !measurements && 'border-b border-black/10')}>
        <td className="py-1.5 pr-2">
          <p className="font-semibold wrap-anywhere">{item.name}</p>
          {details && <p className="text-sm wrap-anywhere">{details}</p>}
        </td>
        <td className="py-1.5 text-right">{item.qty}</td>
        {priced && <td className="py-1.5 text-right">{item.ratePaise === 0 ? '' : formatRupees(item.ratePaise)}</td>}
        {priced && <td className="py-1.5 text-right font-semibold">{item.ratePaise === 0 ? '' : formatRupees(item.qty * item.ratePaise)}</td>}
      </tr>
      {measurements && (
        <tr className="border-b border-black/10">
          <td colSpan={priced ? 4 : 2} className="pb-1.5 text-sm wrap-anywhere">
            {measurements}
          </td>
        </tr>
      )}
    </>
  )
}

function Line({ label, value, strong = false, big = false }: { label: string; value: string; strong?: boolean; big?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-4', (strong || big) && 'font-semibold', big && 'text-lg font-bold')}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
