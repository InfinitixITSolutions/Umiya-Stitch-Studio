'use client'

import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { formatFullDay } from '@/lib/dates'
import type { ShownField } from '@/lib/measurement-sheet'
import { formatMobile } from '@/lib/mobile'
import { formatRupees } from '@/lib/money'
import {
  pageRule,
  PRINTED_WIDTH_MM,
  ROLL_TEXT,
  takesWholeRow,
  valuesPerRow,
  type RollPaper,
  type RollText,
  type SlipTextSize,
} from '@/lib/slip-paper'
import { cn } from '@/lib/utils'
import type { OrderDetail, OrderItemDetail } from '@/server/orders'
import type { SlipSettings } from '@/server/settings'
import { isPricedByItem, measuredPieces, measurementsOf, moneyLines, namesOn, printedSheets } from './slip-content'

/*
 * The slip on a thermal printer's roll. Text is sized in points on a strip as wide as the roll
 * prints, so nothing has to be shrunk to fit. Everything is solid black: a thermal head has no grey.
 */

type RollProps = { ref: Ref<HTMLElement>; order: OrderDetail; shop: SlipSettings; paper: RollPaper; textSize: SlipTextSize }

const pt = (size: number) => ({ fontSize: `${size}pt` })

/** The bill: each item's name on a line of its own, with the quantity, rate and amount under it. */
export function RollBill({ ref, order, shop, paper, textSize, withMeasurements }: RollProps & { withMeasurements: boolean }) {
  const text = ROLL_TEXT[textSize]
  const names = namesOn(order)
  const priced = isPricedByItem(order)

  return (
    <RollPage ref={ref} label="Slip" paper={paper} text={text}>
      <ShopHeading shop={shop} text={text} />
      <div className="border-y border-black py-2">
        <p className="font-bold tabular-nums" style={pt(text.title)}>{`Slip #${order.slipNo}`}</p>
        <p className="font-semibold wrap-anywhere">{names.join(', ')}</p>
        <p className="tabular-nums">{formatMobile(order.mobile)}</p>
        <p>
          Booked <span className="font-semibold whitespace-nowrap">{formatFullDay(order.bookingDate)}</span>
        </p>
        <p>
          Delivery <span className="font-semibold whitespace-nowrap">{formatFullDay(order.deliveryDate)}</span>
        </p>
      </div>
      <Cancelled order={order} text={text} />
      <ul className="grid gap-2 border-b border-black pb-2">
        {order.items.map((item) => (
          <BillItem
            key={item.id}
            item={item}
            priced={priced}
            showPerson={names.length > 1}
            measurements={withMeasurements && !order.sheet ? measurementsOf(item) : ''}
          />
        ))}
      </ul>
      {withMeasurements && order.sheet && (
        <div className="grid gap-1 border-b border-black pb-2">
          {printedSheets(order).map((sheet) => (
            <div key={sheet.personId}>
              {names.length > 1 && <p className="font-bold wrap-anywhere">{sheet.personName}</p>}
              {sheet.lines.map((line) => (
                <p key={line} className="wrap-anywhere">
                  {line}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}
      <dl className="grid gap-0.5 tabular-nums">
        {moneyLines(order).map((line) => (
          <div
            key={line.label}
            className={cn('flex flex-wrap justify-between gap-x-3', line.weight && 'font-bold')}
            style={line.weight === 'big' ? pt(text.title) : undefined}
          >
            <dt>{line.label}</dt>
            <dd className="ml-auto">{line.value}</dd>
          </div>
        ))}
      </dl>
      <Notes notes={order.notes} />
    </RollPage>
  )
}

function BillItem({ item, priced, showPerson, measurements }: { item: OrderItemDetail; priced: boolean; showPerson: boolean; measurements: string }) {
  const details = [showPerson && item.personName, item.notes].filter(Boolean).join(' · ')
  const hasRate = priced && item.ratePaise !== 0
  return (
    <li className="break-inside-avoid">
      <p className="font-bold wrap-anywhere">{item.name}</p>
      {details && <p className="wrap-anywhere">{details}</p>}
      <p className="flex flex-wrap justify-between gap-x-3 tabular-nums">
        <span>{hasRate ? `${item.qty} × ${formatRupees(item.ratePaise)}` : `Qty ${item.qty}`}</span>
        {hasRate && <span className="ml-auto font-semibold">{formatRupees(item.qty * item.ratePaise)}</span>}
      </p>
      {measurements && <p className="wrap-anywhere">{measurements}</p>}
    </li>
  )
}

/**
 * The measurements for the karigar, per piece or, for a Simple order, each person's whole sheet once:
 * the values are the largest thing on the roll.
 */
export function RollMeasurements({ ref, order, shop, paper, textSize }: RollProps) {
  const text = ROLL_TEXT[textSize]
  const names = namesOn(order)
  const pieces = order.sheet ? [] : measuredPieces(order)

  return (
    <RollPage ref={ref} label="Measurement sheet" paper={paper} text={text}>
      <ShopHeading shop={shop} text={text} title="Measurements" />
      <div className="border-y border-black py-2">
        <p className="font-bold tabular-nums" style={pt(text.title)}>{`Slip #${order.slipNo}`}</p>
        <p className="font-semibold wrap-anywhere">{names.join(', ')}</p>
        <p className="tabular-nums">{formatMobile(order.mobile)}</p>
      </div>
      <Cancelled order={order} text={text} />
      {printedSheets(order).map((sheet) => (
        <div key={sheet.personId} className="grid gap-2 border-b border-black pb-2 last:border-b-0">
          <div>
            {names.length > 1 && (
              <p className="font-bold wrap-anywhere" style={pt(text.title)}>
                {sheet.personName}
              </p>
            )}
            <p className="font-bold wrap-anywhere tabular-nums" style={pt(text.title)}>
              {sheet.ordered}
            </p>
            {sheet.notes.map((note) => (
              <p key={note} className="wrap-anywhere">
                {note}
              </p>
            ))}
          </div>
          {sheet.blocks.map((block) => (
            <div key={block.id} className="grid gap-1 break-inside-avoid border-t border-black pt-1.5">
              <p className="font-bold wrap-anywhere">{block.title}</p>
              <RollFields fields={block.fields} paper={paper} textSize={textSize} />
            </div>
          ))}
          {sheet.singles.length > 0 && (
            <div className="break-inside-avoid border-t border-black pt-1.5">
              <RollFields fields={sheet.singles} paper={paper} textSize={textSize} />
            </div>
          )}
        </div>
      ))}
      {pieces.map(({ item, fields }) => (
        <div key={item.id} className="grid gap-1.5 break-inside-avoid border-b border-black pb-2 last:border-b-0">
          <p className="font-bold wrap-anywhere" style={pt(text.title)}>
            {item.name}
            {item.qty > 1 && <span className="tabular-nums">{` ×${item.qty}`}</span>}
            {names.length > 1 && <span className="font-semibold">{` · ${item.personName}`}</span>}
          </p>
          <RollFields fields={fields} paper={paper} textSize={textSize} />
          {item.notes && <p className="wrap-anywhere">{item.notes}</p>}
        </div>
      ))}
      {/* The last piece already ends with a line when something follows it. */}
      <Notes notes={order.notes} ruled={false} />
    </RollPage>
  )
}

function RollFields({ fields, paper, textSize }: { fields: ShownField[]; paper: RollPaper; textSize: SlipTextSize }) {
  const text = ROLL_TEXT[textSize]
  const twoInARow = valuesPerRow(paper, textSize) === 2
  return (
    <dl className={cn('grid gap-x-3 gap-y-1.5', twoInARow ? 'grid-cols-2' : 'grid-cols-1')}>
      {fields.map((field) => (
        <div
          key={field.id}
          className={cn(
            'min-w-0',
            !twoInARow && 'flex flex-wrap items-baseline justify-between gap-x-3',
            twoInARow && takesWholeRow(paper, field.shown) && 'col-span-full',
          )}
        >
          <dt className="wrap-anywhere" style={pt(text.label)}>
            {field.label}
          </dt>
          <dd className={cn('leading-tight font-bold wrap-anywhere tabular-nums', !twoInARow && 'ml-auto text-right')} style={pt(text.value)}>
            {field.shown}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** The strip of paper: shown at its printed size, with the print page made as long as the slip is. */
function RollPage({ ref, label, paper, text, children }: { ref: Ref<HTMLElement>; label: string; paper: RollPaper; text: RollText; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)

  // The slip grows when the logo loads or a choice changes; the page has to follow before Print is tapped.
  useLayoutEffect(() => {
    const node = strip.current
    if (!node) return
    const measure = () => setHeight(node.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <style>{pageRule(paper, height)}</style>
      {/* Centred by the row, not by an auto margin, which would end up in the shared picture. */}
      <div className="flex justify-center print:block">
        <section
          ref={ref}
          aria-label={label}
          className="rounded-xl border bg-white px-4 py-5 text-black print:rounded-none print:border-0 print:p-0"
        >
          <div ref={strip} className="grid max-w-full gap-3 leading-snug" style={{ width: `${PRINTED_WIDTH_MM[paper]}mm`, ...pt(text.body) }}>
            {children}
          </div>
        </section>
      </div>
    </>
  )
}

function ShopHeading({ shop, text, title }: { shop: SlipSettings; text: RollText; title?: string }) {
  return (
    <header className="grid justify-items-center text-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small saved picture (data URL), nothing to optimise */}
      {shop.logo && <img src={shop.logo} alt="" className="mb-1 max-h-16 w-auto max-w-40 object-contain" />}
      <p className="font-bold wrap-anywhere" style={pt(text.title)}>
        {shop.name}
      </p>
      {shop.address && <p className="wrap-anywhere whitespace-pre-line">{shop.address}</p>}
      {shop.phone && <p className="tabular-nums">{shop.phone}</p>}
      {title && <p className="mt-1 font-bold uppercase">{title}</p>}
    </header>
  )
}

function Cancelled({ order, text }: { order: OrderDetail; text: RollText }) {
  if (order.status !== 'cancelled') return null
  return (
    <p className="text-center font-bold" style={pt(text.title)}>
      CANCELLED
    </p>
  )
}

function Notes({ notes, ruled = true }: { notes: string; ruled?: boolean }) {
  if (!notes) return null
  return (
    <p className={cn('wrap-anywhere whitespace-pre-line', ruled && 'border-t border-black pt-2')}>
      <span className="font-semibold">Notes: </span>
      {notes}
    </p>
  )
}
