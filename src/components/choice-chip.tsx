import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

type Props = Omit<ComponentProps<'button'>, 'type' | 'aria-pressed'> & { pressed: boolean }

/** A rounded button that is on or off, for picking one of a few options (a person, Cash/UPI, +7 days). */
export function ChoiceChip({ pressed, className, ...props }: Props) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-base font-medium whitespace-nowrap transition-colors',
        pressed ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background active:bg-muted',
        className,
      )}
      {...props}
    />
  )
}
