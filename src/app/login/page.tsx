import type { Metadata } from 'next'
import { Suspense } from 'react'
import { BrandMark } from '@/components/brand-mark'
import { Skeleton } from '@/components/ui/skeleton'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Log in · Umiya Stitch Studio' }

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-muted/50 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <BrandMark className="size-16 text-3xl" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Umiya Stitch Studio</h1>
            <p className="text-muted-foreground">Log in to open the shop app</p>
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          {/* The form reads ?next= from the URL, so it renders behind a boundary. */}
          <Suspense fallback={<LoginFormSkeleton />}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </main>
  )
}

function LoginFormSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <Skeleton className="h-[4.5rem] w-full" />
      <Skeleton className="h-[4.5rem] w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  )
}
