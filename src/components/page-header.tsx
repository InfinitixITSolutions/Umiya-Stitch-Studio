import type { ReactNode } from 'react'
import { BackButton } from '@/components/back-button'
import { BrandMark } from '@/components/brand-mark'
import { cn } from '@/lib/utils'

/** The bar at the top of an inner page: Back, the title, and an optional action on the right. */
export function PageHeader({
  title,
  subtitle,
  backHref,
  action,
  className,
}: {
  title: ReactNode
  subtitle?: ReactNode
  /** Where Back goes when there is no earlier page in the app to return to. */
  backHref: string
  action?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('sticky top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur', className)}>
      <div className="flex min-h-14 items-center gap-1 px-1">
        <BackButton fallbackHref={backHref} />
        <div className="min-w-0 flex-1 py-2">
          <h1 className="truncate text-lg leading-tight font-semibold">{title}</h1>
          {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
    </header>
  )
}

/** The top bar on Home and Settings: the shop's mark and name. */
export function BrandHeader({ action }: { action?: ReactNode }) {
  return (
    <header className="pt-[env(safe-area-inset-top)]">
      <div className="flex min-h-14 items-center gap-3 px-4">
        <BrandMark className="h-9 min-w-9 max-w-28 rounded-xl" />
        <p className="min-w-0 flex-1 truncate text-lg font-semibold">Umiya Cutpiece</p>
        {action}
      </div>
    </header>
  )
}
