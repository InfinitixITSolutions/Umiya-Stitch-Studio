'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useActionState, useId, useState } from 'react'
import { toast } from 'sonner'
import { SubmitButton } from '@/components/submit-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fail, NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { createCustomerAction, type NewCustomerResult } from '../actions'

type Props = {
  initialMobile: string
  initialName: string
  /** Added while booking an order: go on to the new order instead of the customer page. */
  thenOrder: boolean
}

export function NewCustomerForm({ initialMobile, initialName, thenOrder }: Props) {
  const router = useRouter()
  // Controlled, so what was typed stays after a failed save.
  const [mobile, setMobile] = useState(initialMobile)
  const [name, setName] = useState(initialName)
  const [altMobile, setAltMobile] = useState('')
  const ids = { mobile: useId(), name: useId(), altMobile: useId(), error: useId() }

  const [state, formAction, pending] = useActionState<NewCustomerResult | null, FormData>(async (prev, form) => {
    let result: NewCustomerResult
    try {
      result = await createCustomerAction(prev, form)
    } catch {
      return fail(NOT_SAVED_MESSAGE) // no connection: keep everything on screen
    }
    if (!result.ok) return result

    toast.success('Customer added')
    // Replace, so Back from the customer goes to the search, not to this filled-in form.
    const { accountId, personId } = result.data
    router.replace(thenOrder ? `/orders/new?account=${accountId}&person=${personId}` : `/customers/${accountId}?person=${personId}`)
    // The page stays mounted in the background: start clean if it is opened again.
    setMobile(initialMobile)
    setName(initialName)
    setAltMobile('')
    return null
  }, null)

  const failure = state && !state.ok ? state : null
  const fieldErrors = failure?.fieldErrors
  const existingAccountId = failure?.meta?.accountId
  const formError = failure && !fieldErrors ? failure.error : null

  return (
    <form action={formAction} noValidate className="flex flex-1 flex-col" aria-describedby={formError ? ids.error : undefined}>
      <div className="grid gap-5 px-4 py-5">
        <div className="grid gap-1.5">
          <Label htmlFor={ids.mobile} className="text-base">
            Mobile
          </Label>
          <Input
            id={ids.mobile}
            name="mobile"
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="next"
            autoFocus={!initialMobile}
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            aria-invalid={fieldErrors?.mobile ? true : undefined}
            aria-describedby={fieldErrors?.mobile ? `${ids.mobile}-error` : undefined}
            className="text-lg tabular-nums"
          />
          {fieldErrors?.mobile && (
            <div id={`${ids.mobile}-error`} className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-destructive">{fieldErrors.mobile}</p>
              {existingAccountId && (
                <Link
                  href={thenOrder ? `/orders/new?account=${existingAccountId}` : `/customers/${existingAccountId}`}
                  className="shrink-0 rounded-lg px-3 py-2 font-semibold text-primary active:bg-primary/10"
                >
                  Open
                </Link>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={ids.name} className="text-base">
            Name
          </Label>
          <Input
            id={ids.name}
            name="name"
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
            autoFocus={Boolean(initialMobile)}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={fieldErrors?.name ? true : undefined}
            aria-describedby={fieldErrors?.name ? `${ids.name}-error` : undefined}
            className="text-lg"
          />
          {fieldErrors?.name && (
            <p id={`${ids.name}-error`} className="text-sm font-medium text-destructive">
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={ids.altMobile} className="text-base">
            Second mobile <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id={ids.altMobile}
            name="altMobile"
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            value={altMobile}
            onChange={(event) => setAltMobile(event.target.value)}
            aria-invalid={fieldErrors?.altMobile ? true : undefined}
            aria-describedby={fieldErrors?.altMobile ? `${ids.altMobile}-error` : undefined}
            className="text-lg tabular-nums"
          />
          {fieldErrors?.altMobile && (
            <p id={`${ids.altMobile}-error`} className="text-sm font-medium text-destructive">
              {fieldErrors.altMobile}
            </p>
          )}
        </div>

        {formError && (
          <p id={ids.error} role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 font-medium text-destructive">
            {formError}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 mt-auto border-t bg-background/95 px-4 pt-3 pb-safe backdrop-blur">
        <SubmitButton size="lg" className="w-full" pending={pending} pendingText="Saving…">
          Save customer
        </SubmitButton>
      </div>
    </form>
  )
}
