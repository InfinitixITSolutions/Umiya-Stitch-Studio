'use client'

import { ClipboardListIcon, HomeIcon, PlusIcon, SettingsIcon, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

/**
 * The pages that show the bottom bar. Inner pages (customer, order, forms) have a
 * Back button and their own sticky action bar instead.
 */
const MAIN_PAGES = new Set(['/', '/orders', '/settings'])

/** Home, Orders (all of them, delivered too), a raised "New order" button, and Settings. */
export function BottomNav() {
  const pathname = usePathname()
  if (!MAIN_PAGES.has(pathname)) return null

  return (
    <nav aria-label="Main" className="sticky bottom-0 z-40 mt-auto border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto grid h-16 max-w-md grid-cols-4">
        <NavLink href="/" label="Home" icon={HomeIcon} current={pathname === '/'} />
        <NavLink href="/orders" label="Orders" icon={ClipboardListIcon} current={pathname === '/orders'} />
        <Link
          href="/orders/new"
          className="flex flex-col items-center justify-end gap-1 pb-2 text-xs font-semibold text-primary"
        >
          <span className="-mt-7 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background">
            <PlusIcon aria-hidden className="size-7" />
          </span>
          New order
        </Link>
        <NavLink href="/settings" label="Settings" icon={SettingsIcon} current={pathname === '/settings'} />
      </div>
    </nav>
  )
}

function NavLink({ href, label, icon: Icon, current }: { href: string; label: string; icon: LucideIcon; current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'flex flex-col items-center justify-center gap-1 text-xs font-medium',
        current ? 'text-primary' : 'text-muted-foreground',
      )}
    >
      <Icon aria-hidden className="size-6" />
      {label}
    </Link>
  )
}
