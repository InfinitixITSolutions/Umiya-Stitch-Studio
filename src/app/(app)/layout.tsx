import { BottomNav } from '@/components/bottom-nav'
import { Toaster } from '@/components/ui/sonner'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-primary px-4 py-3 text-primary-foreground">
        <p className="text-lg font-bold tracking-tight">Umiya Stitch Studio</p>
      </header>
      <main className="flex-1 px-4 pt-4 pb-32">{children}</main>
      <BottomNav />
      <Toaster position="top-center" richColors />
    </div>
  )
}
