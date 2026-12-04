import { Suspense } from 'react'
import { BottomNav } from '@/components/bottom-nav'
import { Toaster } from '@/components/ui/sonner'

/**
 * Every signed-in page: one phone-width column, the bottom bar on Home and Settings,
 * and toasts at the top (the bottom of the screen belongs to the keypad and Save bars).
 */
export default function AppLayout({ children }: LayoutProps<'/'>) {
  return (
    <>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col print:max-w-none">{children}</div>
      {/* The bar reads the URL, which inner pages only know at request time. */}
      <Suspense fallback={null}>
        <BottomNav />
      </Suspense>
      <Toaster position="top-center" theme="light" richColors />
    </>
  )
}
