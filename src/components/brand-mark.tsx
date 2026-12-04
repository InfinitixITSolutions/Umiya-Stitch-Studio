import { cn } from '@/lib/utils'

/** The white "U" on Umiya red, as on the home-screen icon. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center rounded-2xl bg-primary font-bold text-primary-foreground', className)}
    >
      U
    </span>
  )
}
