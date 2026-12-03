'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, Plus, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'

export function BottomNav() {
  const path = usePathname()
  // The order form has its own bottom bar (total, Back, Next/Save).
  if (path === '/orders/new' || /^\/orders\/[^/]+\/edit$/.test(path)) return null
  const item = (href: string, label: string, Icon: typeof Home) => {
    const active = href === '/' ? path === '/' : path.startsWith(href)
    return (
      <Link
        href={href}
        className={cn(
          'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium',
          active ? 'text-primary' : 'text-muted-foreground',
        )}
      >
        <Icon className="size-6" aria-hidden />
        {label}
      </Link>
    )
  }
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-safe backdrop-blur" aria-label="Main">
      <div className="mx-auto flex max-w-md items-end px-4">
        {item('/', 'Home', Home)}
        <Link
          href="/orders/new"
          aria-label="New order"
          className="-mt-6 flex size-16 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg active:scale-95"
        >
          <Plus className="size-8" aria-hidden />
        </Link>
        {item('/settings', 'Settings', Settings)}
      </div>
    </nav>
  )
}
