'use client'

import { Loader2Icon } from 'lucide-react'
import { useRef, type ComponentProps, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/** Taps closer together than this count as one: a double tap must not save twice. */
const REPEAT_TAP_MS = 600

type Props = ComponentProps<typeof Button> & {
  pending: boolean
  onPress?: () => void
  /** Label while saving, e.g. "Saving…". Defaults to the normal label. */
  pendingText?: ReactNode
}

/**
 * The button that saves. While `pending` it is disabled and shows a spinner, and a
 * second tap that lands before `pending` turns on is ignored.
 */
export function SubmitButton({ pending, onPress, pendingText, children, disabled, onClick, type = 'submit', ...props }: Props) {
  const lastPress = useRef(Number.NEGATIVE_INFINITY)

  return (
    <Button
      {...props}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      onClick={(event) => {
        const now = performance.now()
        if (pending || now - lastPress.current < REPEAT_TAP_MS) {
          event.preventDefault() // also stops the form from being sent again
          return
        }
        lastPress.current = now
        onClick?.(event)
        onPress?.()
      }}
    >
      {pending && <Loader2Icon aria-hidden className="animate-spin" />}
      {pending && pendingText ? pendingText : children}
    </Button>
  )
}
