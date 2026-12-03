'use client'

import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Props = {
  pending: boolean
  onPress?: () => void
  children: React.ReactNode
  className?: string
  variant?: 'default' | 'outline' | 'destructive' | 'secondary'
}

/** Full-width primary action; disabled while pending so a double tap saves once. */
export function SubmitButton({ pending, onPress, children, className, variant = 'default' }: Props) {
  return (
    <Button
      type={onPress ? 'button' : 'submit'}
      variant={variant}
      disabled={pending}
      aria-busy={pending}
      className={cn('h-12 w-full text-base font-semibold', className)}
      onClick={() => {
        if (!pending) onPress?.()
      }}
    >
      {pending && <Loader2 className="size-5 animate-spin" aria-hidden />}
      {children}
    </Button>
  )
}
