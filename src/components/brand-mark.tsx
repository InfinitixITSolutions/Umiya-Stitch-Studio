import { cn } from '@/lib/utils'

/**
 * The shop's logo (the one uploaded in Settings), or the red "U" on Umiya red until there is one.
 * /logo.png answers with either, so there is nothing to wait for or fall back to here.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the picture is served by our own route and changes when Settings does
    <img src="/logo.png" alt="" aria-hidden className={cn('w-auto shrink-0 rounded-2xl object-contain', className)} />
  )
}
