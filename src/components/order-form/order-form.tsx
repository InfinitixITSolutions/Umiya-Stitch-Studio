'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SubmitButton } from '@/components/submit-button'
import { ItemsStep } from '@/components/order-form/items-step'
import { MeasureStep, type MeasureCard } from '@/components/order-form/measure-step'
import { PaymentStep, plusDays } from '@/components/order-form/payment-step'
import type { ActionResult } from '@/lib/action-result'
import type { GarmentDef, MeasureValues } from '@/lib/garments'
import { formatRupees } from '@/lib/money'
import { clearDraft, loadDraft, saveDraft } from '@/lib/order-draft'
import { computeTotals, orderInputSchema, type OrderInput, type OrderItemInput } from '@/lib/order-schema'
import { cn } from '@/lib/utils'

export type OrderFormProps = {
  mode: 'new' | 'edit'
  account: { id: string; mobile: string; people: { id: string; name: string }[] }
  garments: GarmentDef[]
  /** Latest saved measurements: personId -> garmentId -> values. */
  current: Record<string, Record<string, MeasureValues>>
  initialPersonId: string
  /** Today as YYYY-MM-DD (from the server, so tests and SSR agree). */
  today: string
  /** Edit mode: the order as saved. */
  initial?: OrderInput
  submit: (input: OrderInput) => Promise<ActionResult<{ orderId: string; slipNo: number }>>
  onSaved?: (data: { orderId: string; slipNo: number }) => void
}

const NOT_SAVED = 'Not saved. Check internet and try again.'
const STEPS = ['Items', 'Measurements', 'Dates & payment'] as const
const DEFAULT_DELIVERY_DAYS = 7

const cardKey = (personId: string, garmentTypeId: string) => `${personId}:${garmentTypeId}`

function blankOrder(accountId: string, today: string): OrderInput {
  return {
    clientRef: crypto.randomUUID(),
    accountId,
    bookingDate: today,
    deliveryDate: plusDays(today, DEFAULT_DELIVERY_DAYS),
    adjustmentPaise: 0,
    notes: '',
    items: [],
    advancePaise: 0,
    advanceMethod: 'cash',
  }
}

export function OrderForm(props: OrderFormProps) {
  const { mode, account, garments, current, today, submit, onSaved } = props
  // An unsaved new order comes back from localStorage when the form is created.
  // The page must render this form in the browser only (next/dynamic with ssr: false),
  // so the server never renders a blank form that the draft would then replace.
  const [draft] = useState(() => {
    if (mode !== 'new') return null
    const d = loadDraft(account.id)
    return d && d.items.length > 0 ? d : null
  })
  const [form, setForm] = useState<OrderInput>(() => props.initial ?? draft ?? blankOrder(account.id, today))
  const [step, setStep] = useState(0)
  const [personId, setPersonId] = useState(props.initialPersonId)
  const [invalidKeys, setInvalidKeys] = useState<Set<string>>(new Set())
  const [pending, setPending] = useState(false)
  const [restored, setRestored] = useState(draft !== null)
  const busy = useRef(false)
  const saved = useRef(false)

  // Autosave the draft while typing.
  useEffect(() => {
    if (mode !== 'new' || saved.current || form.items.length === 0) return
    const timer = setTimeout(() => saveDraft(account.id, form), 500)
    return () => clearTimeout(timer)
  }, [form, mode, account.id])

  const totals = computeTotals(form.items, form.adjustmentPaise, mode === 'new' ? form.advancePaise : 0)
  const personName = (id: string) => account.people.find((p) => p.id === id)?.name ?? ''

  const cards: MeasureCard[] = useMemo(() => {
    const seen = new Map<string, MeasureCard>()
    for (const item of form.items) {
      if (!item.garmentTypeId) continue
      const key = cardKey(item.personId, item.garmentTypeId)
      const garment = garments.find((g) => g.id === item.garmentTypeId)
      if (!garment || seen.has(key)) continue
      seen.set(key, {
        key,
        personName: personName(item.personId),
        garment,
        values: item.values ?? {},
        previous: current[item.personId]?.[item.garmentTypeId] ?? null,
      })
    }
    return [...seen.values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.items, garments, current])

  const patch = (p: Partial<OrderInput>) => setForm((f) => ({ ...f, ...p }))
  const setItems = (fn: (items: OrderItemInput[]) => OrderItemInput[]) => setForm((f) => ({ ...f, items: fn(f.items) }))

  const addItem = (garmentTypeId: string | null) =>
    setItems((items) => {
      const same = garmentTypeId && items.findIndex((i) => i.personId === personId && i.garmentTypeId === garmentTypeId)
      if (typeof same === 'number' && same >= 0) return items.map((i, n) => (n === same ? { ...i, qty: i.qty + 1 } : i))
      const values = garmentTypeId ? (current[personId]?.[garmentTypeId] ?? null) : null
      return [...items, { personId, garmentTypeId, itemName: garmentTypeId ? null : '', qty: 1, ratePaise: 0, values, notes: '' }]
    })

  const setCardValues = (key: string, values: MeasureValues, valid: boolean) => {
    setItems((items) =>
      items.map((i) =>
        i.garmentTypeId && cardKey(i.personId, i.garmentTypeId) === key
          ? { ...i, values: Object.keys(values).length ? values : null }
          : i,
      ),
    )
    setInvalidKeys((prev) => {
      const next = new Set(prev)
      if (valid) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const next = () => {
    if (step === 0) {
      if (form.items.length === 0) return void toast.error('Add at least one garment')
      if (form.items.some((i) => !i.garmentTypeId && !(i.itemName ?? '').trim()))
        return void toast.error('Name the item, e.g. Alteration')
    }
    if (step === 1 && invalidKeys.size > 0) return void toast.error('Fix the measurements marked in red')
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
    window.scrollTo?.({ top: 0 })
  }

  const save = async () => {
    if (busy.current) return
    const parsed = orderInputSchema.safeParse(form)
    if (!parsed.success) return void toast.error(parsed.error.issues[0]?.message ?? NOT_SAVED)
    busy.current = true
    setPending(true)
    let result: Awaited<ReturnType<typeof submit>>
    try {
      result = await submit(parsed.data)
    } catch {
      result = { ok: false, error: 'network' }
    }
    busy.current = false
    setPending(false)
    if (!result.ok) {
      const fieldMessage = result.fieldErrors && Object.values(result.fieldErrors)[0]
      return void toast.error(fieldMessage ?? NOT_SAVED)
    }
    saved.current = true
    clearDraft(account.id)
    toast.success(`Slip #${result.data.slipNo} saved`)
    onSaved?.(result.data)
  }

  const startOver = () => {
    clearDraft(account.id)
    setForm(blankOrder(account.id, today))
    setRestored(false)
    setStep(0)
  }

  return (
    <div className="pb-28">
      <ol className="mb-4 grid grid-cols-3 gap-1" aria-label="Steps">
        {STEPS.map((label, n) => (
          <li key={label} aria-current={n === step ? 'step' : undefined} className="space-y-1">
            <span className={cn('block h-1.5 rounded-full', n <= step ? 'bg-primary' : 'bg-muted')} />
            <span className={cn('block text-xs font-medium', n === step ? 'text-foreground' : 'text-muted-foreground')}>
              {`${n + 1} ${label}`}
            </span>
          </li>
        ))}
      </ol>

      {restored && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-3 text-amber-900">
          <span className="font-medium">Continuing your unsaved order</span>
          <button type="button" className="h-11 px-2 font-semibold underline" onClick={startOver}>
            Start over
          </button>
        </div>
      )}

      {step === 0 && (
        <ItemsStep
          people={account.people}
          garments={garments}
          items={form.items}
          personId={personId}
          onPersonChange={setPersonId}
          onAdd={addItem}
          onChangeItem={(index, p) => setItems((items) => items.map((i, n) => (n === index ? { ...i, ...p } : i)))}
          onRemove={(index) => setItems((items) => items.filter((_, n) => n !== index))}
        />
      )}
      {step === 1 && <MeasureStep cards={cards} invalidKeys={invalidKeys} onChange={setCardValues} />}
      {step === 2 && <PaymentStep form={form} mode={mode} totals={totals} onChange={patch} />}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-safe backdrop-blur">
        <div className="mx-auto flex max-w-md items-center gap-3 px-4 pt-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-xl font-bold tabular-nums">{formatRupees(totals.totalPaise)}</p>
          </div>
          {step > 0 && (
            <Button type="button" variant="outline" className="h-12 px-5 text-base" onClick={() => setStep((s) => s - 1)}>
              Back
            </Button>
          )}
          {step < STEPS.length - 1 ? (
            <Button type="button" className="h-12 px-8 text-base font-semibold" onClick={next}>
              Next
            </Button>
          ) : (
            <SubmitButton pending={pending} onPress={save} className="w-auto px-6">
              Save order
            </SubmitButton>
          )}
        </div>
      </div>
    </div>
  )
}
