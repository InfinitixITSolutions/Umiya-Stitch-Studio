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

/** Home, Orders (all of them, delivered too) in the middle, and Settings, with the "New order" + button floating above Orders. */
export function BottomNav() {
  const pathname = usePathname()
  if (!MAIN_PAGES.has(pathname)) return null

  return (
    <nav aria-label="Main" className="sticky bottom-0 z-40 mt-auto border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="relative mx-auto grid h-16 max-w-md grid-cols-3">
        <NavLink href="/" label="Home" icon={HomeIcon} current={pathname === '/'} />
        <NavLink href="/orders" label="Orders" icon={ClipboardListIcon} current={pathname === '/orders'} />
        {/* Floats above the middle tab (Orders), so the most common action is under the thumb. */}
        <Link
          href="/orders/new"
          aria-label="New order"
          className="absolute bottom-full left-1/2 mb-2 flex size-14 -translate-x-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background active:scale-95"
        >
          <PlusIcon aria-hidden className="size-7" />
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
