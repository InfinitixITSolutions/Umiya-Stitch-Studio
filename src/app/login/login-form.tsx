'use client'

import { Loader2 } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useActionState, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ActionResult } from '@/lib/action-result'
import { signIn } from './actions'

export function LoginForm() {
  const next = useSearchParams().get('next') ?? ''
  const [state, action, pending] = useActionState<ActionResult<null> | null, FormData>(signIn, null)
  // Controlled, so the email stays filled in after a failed attempt.
  const [email, setEmail] = useState('')
  const emailId = useId()
  const passwordId = useId()
  const errorId = useId()
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined
  const formError = state && !state.ok && !fieldErrors ? state.error : null

  return (
    <form action={action} noValidate className="space-y-5" aria-describedby={formError ? errorId : undefined}>
      <input type="hidden" name="next" value={next} />
      <div className="space-y-2">
        <Label htmlFor={emailId}>Email</Label>
        <Input
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={fieldErrors?.email ? true : undefined}
          required
        />
        {fieldErrors?.email && <p className="text-sm text-destructive">{fieldErrors.email}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor={passwordId}>Password</Label>
        <Input
          id={passwordId}
          name="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={fieldErrors?.password ? true : undefined}
          required
        />
        {fieldErrors?.password && <p className="text-sm text-destructive">{fieldErrors.password}</p>}
      </div>
      {formError && (
        <p id={errorId} role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {formError}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        Log in
      </Button>
    </form>
  )
}
