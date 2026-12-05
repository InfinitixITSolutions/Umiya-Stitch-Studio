'use client'

import { PlusIcon } from 'lucide-react'
import Link from 'next/link'
import { useId, useRef, useState, useTransition, type FormEvent } from 'react'
import { toast } from 'sonner'
import { ChoiceChip } from '@/components/choice-chip'
import { MoneyInput } from '@/components/money-input'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useOnHide } from '@/hooks/use-on-hide'
import { fieldErrorsByPath, NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { todayIso } from '@/lib/dates'
import { formatRupees } from '@/lib/money'
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, paymentInputSchema, saveErrorMessage, type PaymentMethod } from '@/lib/order-schema'
import { cn } from '@/lib/utils'
import { addPaymentAction } from '../actions'

type Props = {
  orderId: string
  /** What is left to pay (0 when paid or overpaid): the Add payment sheet starts with it. */
  duePaise: number
  /** No rates yet: nothing is due, but an advance can still be taken. */
  unpriced?: boolean
  /** Edit shows only while the order can be edited. */
  canEdit: boolean
}

/** The bar at the bottom of the order page: Edit, and + Add payment with its sheet. */
export function OrderBar({ orderId, duePaise, unpriced = false, canEdit }: Props) {
  const [open, setOpen] = useState(false)
  // Each opening is a fresh form, with what is due now and today's date.
  const [opening, setOpening] = useState(0)
  useOnHide(() => setOpen(false))

  return (
    <div className="sticky bottom-0 mt-auto border-t bg-background/95 px-4 pt-3 pb-safe backdrop-blur">
      <div className={cn('grid gap-2', canEdit && 'grid-cols-2')}>
        {canEdit && (
          <Button asChild variant="outline" size="lg">
            <Link href={`/orders/${orderId}/edit`}>Edit</Link>
          </Button>
        )}
        <Button
          type="button"
          size="lg"
          onClick={() => {
            setOpening((count) => count + 1)
            setOpen(true)
          }}
        >
          <PlusIcon aria-hidden />
          Add payment
        </Button>
      </div>
      <AddPaymentSheet key={opening} open={open} onOpenChange={setOpen} orderId={orderId} duePaise={duePaise} unpriced={unpriced} />
    </div>
  )
}

type SheetProps = { open: boolean; onOpenChange: (open: boolean) => void; orderId: string; duePaise: number; unpriced: boolean }

function AddPaymentSheet({ open, onOpenChange, orderId, duePaise, unpriced }: SheetProps) {
  const formId = useId()
  const ids = { amount: `${formId}-amount`, method: `${formId}-method`, paidOn: `${formId}-paid-on`, note: `${formId}-note` }
  const amountRef = useRef<HTMLInputElement>(null)
  // The phone's today, read when the sheet opens: the page itself may have been open since yesterday.
  const [today] = useState(() => todayIso())
  const [amountPaise, setAmountPaise] = useState<number | null>(duePaise > 0 ? duePaise : null)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [paidOn, setPaidOn] = useState(today)
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, startSave] = useTransition()

  const overPaise = amountPaise !== null && !unpriced ? amountPaise - duePaise : 0
  const clearError = (field: string) =>
    setErrors((current) => {
      if (!(field in current)) return current
      const rest = { ...current }
      delete rest[field]
      return rest
    })

  function save(event: FormEvent) {
    event.preventDefault()
    const parsed = paymentInputSchema(today).safeParse({ amountPaise, method, paidOn, note })
    if (!parsed.success) {
      const fieldErrors = fieldErrorsByPath(parsed.error.issues)
      setErrors(fieldErrors)
      if (fieldErrors.amountPaise) amountRef.current?.focus()
      return
    }
    const payment = parsed.data
    setErrors({})
    startSave(async () => {
      const result = await addPaymentAction(orderId, payment).catch(() => null)
      if (!result) {
        toast.error(NOT_SAVED_MESSAGE)
        return
      }
      if (!result.ok) {
        // What was typed stays, so it can be saved again.
        if (result.fieldErrors) setErrors(result.fieldErrors)
        toast.error(saveErrorMessage(result.error))
        return
      }
      onOpenChange(false)
      toast.success(`${formatRupees(payment.amountPaise)} payment saved`)
    })
  }

  return (
    <Drawer open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DrawerContent>
        <form onSubmit={save} noValidate className="mx-auto w-full max-w-md overflow-y-auto">
          <DrawerHeader>
            <DrawerTitle className="text-lg font-semibold">Add payment</DrawerTitle>
            <DrawerDescription className="text-base">
              {unpriced
                ? 'The amount is not set yet. You can still take an advance.'
                : duePaise > 0
                  ? `${formatRupees(duePaise)} is due on this order.`
                  : 'Nothing is due on this order.'}
            </DrawerDescription>
          </DrawerHeader>

          <div className="grid gap-4 px-4">
            <div className="grid gap-1.5">
              <MoneyInput
                ref={amountRef}
                id={ids.amount}
                label="Amount"
                valuePaise={amountPaise}
                onChange={(paise) => {
                  setAmountPaise(paise)
                  clearError('amountPaise')
                }}
                error={errors.amountPaise}
              />
              {overPaise > 0 && !errors.amountPaise && (
                <p className="text-sm font-medium text-amber-700">{`${formatRupees(overPaise)} more than what is due`}</p>
              )}
            </div>

            <div className="grid gap-2">
              <p id={ids.method} className="text-base font-medium">
                Paid by
              </p>
              <div role="group" aria-labelledby={ids.method} className="flex flex-wrap gap-2">
                {PAYMENT_METHODS.map((option) => (
                  <ChoiceChip key={option} pressed={method === option} onClick={() => setMethod(option)}>
                    {PAYMENT_METHOD_LABEL[option]}
                  </ChoiceChip>
                ))}
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={ids.paidOn} className="text-base">
                Paid on
              </Label>
              <Input
                id={ids.paidOn}
                type="date"
                max={today}
                value={paidOn}
                onChange={(event) => {
                  setPaidOn(event.target.value)
                  clearError('paidOn')
                }}
                aria-invalid={errors.paidOn ? true : undefined}
                className="text-lg"
              />
              {errors.paidOn && <p className="text-sm font-medium text-destructive">{errors.paidOn}</p>}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={ids.note} className="text-base">
                Note <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={ids.note}
                maxLength={200}
                autoComplete="off"
                enterKeyHint="done"
                placeholder="e.g. Paid by his brother"
                value={note}
                onChange={(event) => {
                  setNote(event.target.value)
                  clearError('note')
                }}
                aria-invalid={errors.note ? true : undefined}
                className="text-lg"
              />
              {errors.note && <p className="text-sm font-medium text-destructive">{errors.note}</p>}
            </div>
          </div>

          <DrawerFooter className="pb-safe">
            <SubmitButton size="lg" pending={saving} pendingText="Saving…">
              Save payment
            </SubmitButton>
            <DrawerClose asChild>
              <Button type="button" variant="outline" size="lg" disabled={saving}>
                Cancel
              </Button>
            </DrawerClose>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  )
}
