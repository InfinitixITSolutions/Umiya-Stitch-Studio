'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { toast } from 'sonner'
import { createOrderAction, updateOrderAction } from '@/app/(app)/orders/actions'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { measureFieldId } from '@/components/garment-measure-form'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useGoBack } from '@/hooks/use-go-back'
import { useOnHide } from '@/hooks/use-on-hide'
import { fail, fieldErrorsByPath, type ActionFailure, type ActionResult } from '@/lib/action-result'
import type { GarmentDef, StoredValues } from '@/lib/measurement-values'
import { formatRupees, isUnpriced } from '@/lib/money'
import {
  buildOrderInput,
  cardTexts,
  clearDraft,
  draftTotals,
  emptyDraft,
  invalidFields,
  isBlankDraft,
  itemDisplayName,
  itemsStepErrors,
  loadDraft,
  matchFlow,
  matchPricing,
  measureGroups,
  newClientRef,
  paymentStepErrors,
  saveDraft,
  sheetGroups,
  startTexts,
  type DraftItem,
  type FormErrors,
  type MeasureGroup,
  type OrderDraft,
  type OrderStep,
} from '@/lib/order-draft'
import { MAX_QTY, orderEditSchema, orderInputSchema, saveErrorMessage, type OrderFlow, type PricingMode } from '@/lib/order-schema'
import { cn } from '@/lib/utils'
import { ItemsStep, type OrderPerson } from './items-step'
import { measureCardPrefix, MeasureStep, type MeasureCard } from './measure-step'
import { PaymentStep } from './payment-step'
import { QuantityList } from './quantity-list'
import { SheetStep } from './sheet-step'
import type { OrderTailor } from './tailor-picker'

export type { OrderPerson, OrderTailor }

/** An open order, as the edit page starts from it. */
export type EditableOrder = {
  orderId: string
  slipNo: number
  bookingDate: string
  deliveryDate: string
  adjustmentPaise: number
  /** The one amount the whole order costs, or null when each item has its rate. */
  fixedTotalPaise: number | null
  /** The listed tailor the order was given to, or null. */
  tailorId: string | null
  /** The tailor's name as booked (a listed tailor's, a one-off name, or a deleted tailor's); null for none. */
  tailorName: string | null
  notes: string
  /** Payments already received (they are added on the order page, not here). */
  paidPaise: number
  items: {
    id: string
    personId: string
    garmentTypeId: string | null
    itemName: string
    qty: number
    ratePaise: number | null
    notes: string
  }[]
}

export type OrderFormProps = {
  mode: 'new' | 'edit'
  accountId: string
  /** Family members who can be picked (archived ones left out). */
  people: OrderPerson[]
  /** The name of everyone a line may belong to, archived family members included. */
  personNames: Record<string, string>
  garments: GarmentDef[]
  /** The shop's tailors (Settings), offered as chips on the last step. */
  tailors: OrderTailor[]
  /** Where each measurement card starts, by groupKey: current measurements, or the order's own when editing. */
  baselines: Record<string, StoredValues>
  /** The family member garments are added for at first. */
  initialPersonId: string
  /** The shop's date, from the server, so a phone with a wrong clock books the right day. */
  today: string
  /**
   * Whether items carry their rates or the whole order has one amount. A new order follows the shop's
   * setting; an edit follows the order itself. Defaults to each item.
   */
  pricing?: PricingMode
  /** How the order is typed. A new order follows the shop's setting; an edit follows the order itself. */
  flow?: OrderFlow
  /** Editing a Simple order: who is on the sheet saved with it. */
  onSheet?: string[]
  order?: EditableOrder
}

/** The Simple flow has no step 1: garments are counted on the last page. */
const STEP_NAMES: Record<OrderFlow, Record<OrderStep, string>> = {
  detailed: { 1: 'Items', 2: 'Measurements', 3: 'Dates & payment' },
  simple: { 1: 'Items', 2: 'Measurements', 3: 'Quantity & payment' },
}
/** Autosave waits for a short pause in typing. */
const DRAFT_DELAY_MS = 500

const noSubscribe = () => () => {}

/**
 * A new order, or changes to an open one, in steps on one page. Detailed: items, each
 * garment's measurements, then dates and payment. Simple: every measurement on one sheet,
 * then quantity with the dates and payment. A new order is kept in this phone's storage
 * while it is typed, so a failed save, a closed tab or a reload loses nothing.
 */
export function OrderForm(props: OrderFormProps) {
  // The draft lives in the phone's storage: draw the form once the page runs in the browser.
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false)
  return inBrowser ? <OrderFormBody {...props} /> : <OrderFormSkeleton />
}

/** Stores the draft, or removes it when nothing worth keeping was entered. */
function keepDraft(accountId: string, draft: OrderDraft) {
  if (isBlankDraft(draft)) clearDraft(accountId)
  else saveDraft(accountId, draft)
}

function startingDraft(
  { mode, accountId, order, tailors }: OrderFormProps,
  pricing: PricingMode,
  flow: OrderFlow,
): { draft: OrderDraft; restored: boolean; notice: string | null } {
  const listed = (tailorId: string | null) => (tailors.some((tailor) => tailor.id === tailorId) ? tailorId : null)
  if (mode === 'edit' && order) {
    // A tailor deleted since the order was booked, or a one-off name, shows under Other.
    const tailorId = listed(order.tailorId)
    return {
      restored: false,
      notice: null,
      draft: {
        ...emptyDraft(accountId, pricing, flow),
        items: order.items.map((item) => ({ key: item.id, ...item })),
        bookingDate: order.bookingDate,
        deliveryDate: order.deliveryDate,
        adjustment: order.adjustmentPaise > 0 ? 'extra' : 'discount',
        adjustmentPaise: order.adjustmentPaise === 0 ? null : Math.abs(order.adjustmentPaise),
        totalPaise: order.fixedTotalPaise,
        tailorId,
        tailorOther: tailorId === null ? order.tailorName : null,
        notes: order.notes,
      },
    }
  }
  const saved = loadDraft(accountId)
  if (saved && !isBlankDraft(saved)) {
    // The shop's settings may have changed since this was typed.
    const { draft, notice } = matchPricing(saved, pricing)
    // The tailor may have been deleted in Settings since this was typed.
    return { draft: { ...matchFlow(draft, flow), tailorId: listed(draft.tailorId) }, restored: true, notice }
  }
  return { draft: emptyDraft(accountId, pricing, flow), restored: false, notice: null }
}

const without = (errors: FormErrors, keys: string[]) =>
  keys.some((key) => key in errors) ? Object.fromEntries(Object.entries(errors).filter(([key]) => !keys.includes(key))) : errors

/** Errors from the schema name values as "items.0.values.<field>" or "sheet.0.garments.1.values.<field>"; the pages know them by field. */
function normalizeErrors(errors: Record<string, string>): FormErrors {
  return Object.fromEntries(
    Object.entries(errors).map(([key, message]) => [key.replace(/^(?:items\.\d+|sheet\.\d+\.garments\.\d+)\.values\./, 'values.'), message]),
  )
}

function stepOfError(key: string, flow: OrderFlow): OrderStep {
  if (key === 'items' || key.startsWith('items.')) return flow === 'simple' ? 3 : 1
  if (key.startsWith('values.')) return 2
  return 3
}

function OrderFormBody(props: OrderFormProps) {
  const { mode, accountId, people, personNames, garments, tailors, baselines, initialPersonId, today, order } = props
  const pricing = props.pricing ?? 'item'
  const flow = props.flow ?? 'detailed'
  const simple = flow === 'simple'
  const router = useRouter()
  const goBack = useGoBack(order ? `/orders/${order.orderId}` : `/customers/${accountId}`)
  const formId = useId()
  const [initial] = useState(() => startingDraft(props, pricing, flow))
  const [draft, setDraft] = useState(initial.draft)
  const [restored, setRestored] = useState(initial.restored)
  const [pricingNotice, setPricingNotice] = useState(initial.notice)
  const [pickedPersonId, setActivePersonId] = useState(initialPersonId)
  const [errors, setErrors] = useState<FormErrors>({})
  const [measureTried, setMeasureTried] = useState(false)
  const [openCards, setOpenCards] = useState<Record<string, boolean>>({})
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [askStartOver, setAskStartOver] = useState(false)
  const [pending, startTransition] = useTransition()
  const keepsDraft = mode === 'new'
  const latest = useRef(draft)
  /** A save is on its way: a second tap must not send the order again. */
  const saving = useRef(false)
  /** The order was saved: its draft must not be stored again. */
  const saved = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  const focusTarget = useRef<string | null>(null)

  // After a step change or a failed check, move the focus where the user needs to look.
  useEffect(() => {
    if (focusHeading.current) {
      focusHeading.current = false
      headingRef.current?.focus({ preventScroll: true })
    }
    if (focusTarget.current) {
      const target = document.getElementById(focusTarget.current)
      focusTarget.current = null
      target?.focus()
    }
  })

  // Autosave, a moment after the last change.
  useEffect(() => {
    latest.current = draft
    if (!keepsDraft) return
    // Nothing was typed yet: a restored draft stays stored as it is, even if it shows little in this flow.
    if (draft === initial.draft) return
    const timer = setTimeout(() => {
      if (!saved.current) keepDraft(accountId, draft)
    }, DRAFT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [draft, initial, keepsDraft, accountId])

  // The phone may close the tab once it is in the background: store what is typed right away.
  useEffect(() => {
    if (!keepsDraft) return
    const flush = () => {
      if (!saved.current && latest.current !== initial.draft) keepDraft(accountId, latest.current)
    }
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', flushWhenHidden)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden)
      window.removeEventListener('pagehide', flush)
    }
  }, [initial, keepsDraft, accountId])

  // Leaving the page (it stays mounted, hidden): keep the latest typing, or, after a save,
  // start clean in case this page is opened again.
  useOnHide(() => {
    if (!keepsDraft) return
    if (saved.current) startFresh()
    else if (latest.current !== initial.draft) keepDraft(accountId, latest.current)
  })

  function startFresh() {
    const fresh = emptyDraft(accountId, pricing, flow)
    latest.current = fresh
    saved.current = false
    saving.current = false
    setDraft(fresh)
    setRestored(false)
    setPricingNotice(null)
    setErrors({})
    setMeasureTried(false)
    setOpenCards({})
    setFocusKey(null)
    setActivePersonId(initialPersonId)
  }

  // Someone with a line may have been archived since: they still need a chip, and their sheet.
  const sheetPeople = [...people]
  for (const { personId } of draft.items) {
    if (!sheetPeople.some((person) => person.id === personId)) sheetPeople.push({ id: personId, name: personNames[personId] ?? '' })
  }
  // Their chip goes with their last line. What is added next must be for someone on screen, not for them.
  const pickedIsShown = !simple || sheetPeople.some((person) => person.id === pickedPersonId)
  const activePersonId = pickedIsShown ? pickedPersonId : (sheetPeople[0]?.id ?? pickedPersonId)
  const groups = simple ? sheetPeople.flatMap((person) => sheetGroups(person.id, garments)) : measureGroups(draft.items, garments)
  const steps: OrderStep[] = simple ? [2, 3] : groups.length > 0 ? [1, 2, 3] : [1, 3]
  const step: OrderStep = steps.includes(draft.step) ? draft.step : 3
  const previous = steps[steps.indexOf(step) - 1]
  const showPeople = new Set([...people.map((person) => person.id), ...draft.items.map((item) => item.personId)]).size > 1
  const paidPaise = mode === 'edit' ? (order?.paidPaise ?? 0) : (draft.advancePaise ?? 0)
  const totals = draftTotals(draft, paidPaise, pricing)
  const textsOf = (group: MeasureGroup) => cardTexts(draft, group.key, group.garment.fields, baselines[group.key])

  // ── Changes ──

  function clearItemErrors(index?: number) {
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(
          ([key]) => key !== 'items' && !key.startsWith(index === undefined ? 'items.' : `items.${index}.`),
        ),
      ),
    )
  }

  function addItem(garmentTypeId: string | null) {
    clearItemErrors()
    // Tapping a garment this person already has adds one more piece.
    const existing = garmentTypeId
      ? draft.items.findLastIndex((item) => item.personId === activePersonId && item.garmentTypeId === garmentTypeId)
      : -1
    if (existing >= 0) {
      setDraft((current) => ({
        ...current,
        items: current.items.map((item, index) => (index === existing ? { ...item, qty: Math.min(MAX_QTY, item.qty + 1) } : item)),
      }))
      return
    }
    const key = newClientRef()
    const garment = garments.find((candidate) => candidate.id === garmentTypeId)
    const item: DraftItem = { key, personId: activePersonId, garmentTypeId, itemName: garment?.name ?? '', qty: 1, ratePaise: null, notes: '' }
    setDraft((current) => ({ ...current, items: [...current.items, item] }))
    setFocusKey(garmentTypeId === null ? key : null)
  }

  function changeItem(key: string, patch: Partial<DraftItem>) {
    clearItemErrors(draft.items.findIndex((item) => item.key === key))
    setDraft((current) => ({ ...current, items: current.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) }))
  }

  function removeItem(key: string) {
    clearItemErrors()
    setDraft((current) => ({ ...current, items: current.items.filter((item) => item.key !== key) }))
  }

  /** The Simple flow's − 0 +: counting a garment puts it on the order, and 0 takes it off. */
  function changeQty(garmentTypeId: string, key: string | null, qty: number) {
    if (key !== null) return qty < 1 ? removeItem(key) : changeItem(key, { qty })
    if (qty < 1) return
    clearItemErrors()
    const itemName = garments.find((garment) => garment.id === garmentTypeId)?.name ?? ''
    const item: DraftItem = { key: newClientRef(), personId: activePersonId, garmentTypeId, itemName, qty, ratePaise: null, notes: '' }
    setDraft((current) => ({ ...current, items: [...current.items, item] }))
  }

  function changeMeasure(key: string, fieldId: string, text: string) {
    setErrors((current) => without(current, [`values.${fieldId}`]))
    setDraft((current) => ({
      ...current,
      measureTexts: { ...current.measureTexts, [key]: { ...current.measureTexts[key], [fieldId]: text } },
    }))
  }

  function changeDetails(patch: Partial<OrderDraft>) {
    const errorKeys: Record<string, string> = { adjustment: 'adjustmentPaise', totalPaise: 'fixedTotalPaise' }
    const touched = Object.keys(patch).map((key) => errorKeys[key] ?? key)
    if ('bookingDate' in patch) touched.push('deliveryDate')
    setErrors((current) => without(current, touched))
    setDraft((current) => ({ ...current, ...patch }))
  }

  // ── Moving between steps ──

  function goTo(next: OrderStep) {
    setDraft((current) => ({ ...current, step: next }))
    setRestored(false)
    focusHeading.current = true
    window.scrollTo({ top: 0 })
  }

  /** The input an error belongs to, to put the focus there. */
  function inputIdFor(errorKey: string): string | null {
    const itemField = /^items\.(\d+)\.(itemName|ratePaise)$/.exec(errorKey)
    if (itemField) {
      const item = draft.items[Number(itemField[1])]
      if (!item) return null
      return itemField[2] === 'itemName' ? `${formId}-name-${item.key}` : `${formId}-rate-${item.key}`
    }
    const inputs: Record<string, string> = {
      items: `${formId}-items`, // the message itself, in the Simple flow's quantity list
      bookingDate: `${formId}-booking`,
      deliveryDate: `${formId}-delivery`,
      adjustmentPaise: `${formId}-adjustment`,
      fixedTotalPaise: `${formId}-total`,
      advancePaise: `${formId}-advance`,
      notes: `${formId}-notes`,
    }
    return inputs[errorKey] ?? null
  }

  /** The Simple flow shows one person's lines at a time: bring up the one the error is on. */
  function showPersonOf(errorKey: string) {
    const line = /^items\.(\d+)\./.exec(errorKey)
    const item = line ? draft.items[Number(line[1])] : undefined
    if (simple && item) setActivePersonId(item.personId)
  }

  function showErrors(found: FormErrors) {
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) showPersonOf(first)
    focusTarget.current = first ? inputIdFor(first) : null
  }

  function next() {
    if (step === 1) {
      const found = itemsStepErrors(draft)
      if (Object.keys(found).length > 0) return showErrors(found)
      setErrors({})
      goTo(groups.length > 0 ? 2 : 3)
      return
    }
    for (const group of groups) {
      const invalid = invalidFields(group.garment.fields, textsOf(group))[0]
      if (invalid) {
        setMeasureTried(true)
        setOpenCards((current) => ({ ...current, [group.key]: true }))
        if (simple) setActivePersonId(group.personId)
        focusTarget.current = measureFieldId(measureCardPrefix(formId, group.key), invalid.id)
        return
      }
    }
    goTo(3)
  }

  // ── Saving ──

  function showFailure(failure: ActionFailure) {
    if (!failure.fieldErrors) {
      toast.error(saveErrorMessage(failure.error))
      return
    }
    const found = normalizeErrors(failure.fieldErrors)
    const target = Math.min(...Object.keys(found).map((key) => stepOfError(key, flow))) as OrderStep
    setErrors(found)
    if (target === 2) {
      setMeasureTried(true)
      const fieldIds = Object.keys(found).flatMap((key) => (key.startsWith('values.') ? [key.slice('values.'.length)] : []))
      for (const group of groups) {
        if (group.garment.fields.some((field) => fieldIds.includes(field.id))) {
          setOpenCards((current) => ({ ...current, [group.key]: true }))
        }
      }
      if (simple) {
        const owner = groups.find((group) =>
          group.garment.fields.some((field) => fieldIds.includes(field.id) && textsOf(group)[field.id]?.trim()),
        )
        if (owner) setActivePersonId(owner.personId)
      }
    }
    if (target !== step) goTo(target)
    showPersonOf(Object.keys(found)[0])
    focusTarget.current = inputIdFor(Object.keys(found)[0])
    toast.error(saveErrorMessage('check_fields'))
  }

  function submit<T>(call: () => Promise<ActionResult<T>>, onSaved: (data: T) => void) {
    saving.current = true
    startTransition(async () => {
      const result = await call().catch(() => fail('network'))
      if (!result.ok) {
        saving.current = false
        showFailure(result)
        return
      }
      onSaved(result.data)
    })
  }

  function save() {
    if (saving.current) return
    const found = { ...(simple ? itemsStepErrors(draft) : {}), ...paymentStepErrors(draft, today, pricing) }
    if (Object.keys(found).length > 0) return showErrors(found)

    const input = buildOrderInput(draft, {
      garments,
      baselines,
      today,
      pricing,
      keepHiddenValues: mode === 'edit',
      selectable: people.map((person) => person.id),
      onSheet: props.onSheet,
    })

    if (mode === 'edit' && order) {
      // The schema keeps only what an edit may change (no client ref, no advance).
      const parsed = orderEditSchema.safeParse(input)
      if (!parsed.success) return showFailure(fail('check_fields', fieldErrorsByPath(parsed.error.issues)))
      submit(
        () => updateOrderAction(order.orderId, parsed.data),
        () => {
          toast.success(`Slip #${order.slipNo} saved`)
          goBack()
        },
      )
      return
    }

    const parsed = orderInputSchema.safeParse(input)
    if (!parsed.success) return showFailure(fail('check_fields', fieldErrorsByPath(parsed.error.issues)))
    keepDraft(accountId, draft) // if this save fails, a reload still has the order
    submit(
      () => createOrderAction(parsed.data),
      ({ orderId, slipNo }) => {
        saved.current = true
        clearDraft(accountId)
        toast.success(`Slip #${slipNo} saved`)
        // Replace: Back from the order goes to the customer, not to an empty form.
        router.replace(`/orders/${orderId}`)
      },
    )
  }

  // ── Screen ──

  const cards: MeasureCard[] = groups.map((group) => {
    const texts = textsOf(group)
    const start = startTexts(group.garment.fields, baselines[group.key])
    const neverMeasured = Object.values(start).every((text) => text === '')
    const needsFixing = measureTried && invalidFields(group.garment.fields, texts).length > 0
    return { group, texts, start, open: needsFixing || (openCards[group.key] ?? neverMeasured) }
  })
  const measureErrors = Object.fromEntries(
    Object.entries(errors).flatMap(([key, message]) => (key.startsWith('values.') ? [[key.slice('values.'.length), message]] : [])),
  )
  const lines = draft.items.map((item) => ({
    key: item.key,
    label: [
      `${itemDisplayName(item, garments)}${item.qty > 1 ? ` ×${item.qty}` : ''}`,
      showPeople ? personNames[item.personId] : null,
    ]
      .filter(Boolean)
      .join(' · '),
    amountPaise: item.qty * (item.ratePaise ?? 0),
  }))

  return (
    <div className="flex flex-1 flex-col">
      <StepHeader flow={flow} steps={steps} step={step} />

      {restored && (
        <div role="status" className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 py-1 pr-1 pl-4 text-amber-950">
          <div className="min-w-0 flex-1 py-1.5">
            <p className="text-sm font-medium">Continuing your unsaved order</p>
            {pricingNotice && <p className="mt-0.5 text-sm">{pricingNotice}</p>}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAskStartOver(true)} className="text-amber-950 hover:bg-amber-100">
            Start over
          </Button>
        </div>
      )}

      <div className="flex-1 px-4 pt-4 pb-6">
        {step === 1 && (
          <ItemsStep
            formId={formId}
            headingRef={headingRef}
            items={draft.items}
            pricing={pricing}
            people={people}
            personNames={personNames}
            garments={garments}
            activePersonId={activePersonId}
            showPeople={showPeople}
            errors={errors}
            focusKey={focusKey}
            onActivePerson={setActivePersonId}
            onAdd={addItem}
            onChange={changeItem}
            onRemove={removeItem}
          />
        )}
        {step === 2 && simple && (
          <SheetStep
            formId={formId}
            headingRef={headingRef}
            people={sheetPeople}
            activePersonId={activePersonId}
            groups={groups.filter((group) => group.personId === activePersonId)}
            textsOf={textsOf}
            showInvalid={measureTried}
            fieldErrors={measureErrors}
            onActivePerson={setActivePersonId}
            onChange={changeMeasure}
          />
        )}
        {step === 2 && !simple && (
          <MeasureStep
            formId={formId}
            headingRef={headingRef}
            cards={cards}
            personNames={personNames}
            showPeople={showPeople}
            showInvalid={measureTried}
            fieldErrors={measureErrors}
            onToggle={(key, open) => setOpenCards((current) => ({ ...current, [key]: !open }))}
            onChange={changeMeasure}
          />
        )}
        {step === 3 && (
          <div className="grid gap-6">
            {simple && (
              <QuantityList
                formId={formId}
                headingRef={headingRef}
                items={draft.items}
                pricing={pricing}
                people={sheetPeople}
                personNames={personNames}
                garments={garments}
                activePersonId={activePersonId}
                errors={errors}
                focusKey={focusKey}
                onActivePerson={setActivePersonId}
                onQty={changeQty}
                onAddOther={() => addItem(null)}
                onChange={changeItem}
                onRemove={removeItem}
              />
            )}
            <PaymentStep
              formId={formId}
              headingRef={simple ? null : headingRef}
              mode={mode}
              pricing={pricing}
              draft={draft}
              tailors={tailors}
              today={today}
              lines={lines}
              totals={totals}
              paidPaise={paidPaise}
              errors={errors}
              onChange={changeDetails}
            />
          </div>
        )}
      </div>

      <div className="sticky bottom-0 mt-auto border-t bg-background/95 px-4 pt-3 pb-safe backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-muted-foreground">Total</p>
            <output aria-label="Order total" aria-live="off" className="block truncate text-xl leading-tight font-semibold tabular-nums">
              {isUnpriced(totals.totalPaise) ? 'Not set yet' : formatRupees(totals.totalPaise)}
            </output>
          </div>
          {previous && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              aria-label={`Back to ${STEP_NAMES[flow][previous]}`}
              disabled={pending}
              onClick={() => goTo(previous)}
            >
              Back
            </Button>
          )}
          {step === 3 ? (
            <SubmitButton type="button" size="lg" pending={pending} pendingText="Saving…" onPress={save}>
              {mode === 'edit' ? 'Save changes' : 'Save order'}
            </SubmitButton>
          ) : (
            <Button type="button" size="lg" onClick={next}>
              Next
            </Button>
          )}
        </div>
      </div>

      {keepsDraft && (
        <ConfirmSheet
          open={askStartOver}
          onOpenChange={setAskStartOver}
          title="Start a new order?"
          message="The items and amounts typed so far will be cleared."
          confirmLabel="Start over"
          destructive
          onConfirm={() => {
            clearDraft(accountId)
            startFresh()
            setAskStartOver(false)
          }}
        />
      )}
    </div>
  )
}

function StepHeader({ flow, steps, step }: { flow: OrderFlow; steps: OrderStep[]; step: OrderStep }) {
  const shown: readonly OrderStep[] = flow === 'simple' ? [2, 3] : [1, 2, 3]
  return (
    <nav aria-label="Order steps" className="border-b px-4 pt-2 pb-2.5">
      <ol className={cn('grid gap-2', flow === 'simple' ? 'grid-cols-2' : 'grid-cols-3')}>
        {shown.map((n, index) => {
          const used = steps.includes(n)
          return (
            <li
              key={n}
              aria-current={n === step ? 'step' : undefined}
              className={cn('grid content-start gap-1.5 text-sm leading-tight', !used && 'opacity-40')}
            >
              <span aria-hidden className={cn('h-1 rounded-full', used && n <= step ? 'bg-primary' : 'bg-muted')} />
              <span className={n === step ? 'font-semibold' : 'text-muted-foreground'}>
                <span className="tabular-nums">{index + 1}</span> {STEP_NAMES[flow][n]}
              </span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export function OrderFormSkeleton() {
  return (
    <div aria-hidden className="grid gap-5 px-4 py-4">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-11 w-40 rounded-full" />
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
    </div>
  )
}
