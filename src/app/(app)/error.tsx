'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'

/** Shown when a page could not load (usually no internet). Retry fetches the page again. */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <p className="text-lg font-semibold">This page could not load</p>
      <p className="text-muted-foreground">Check internet and try again.</p>
      <Button size="lg" className="mt-3 w-full max-w-xs" onClick={() => retry()}>
        Try again
      </Button>
      <Link href="/" className="px-4 py-3 font-medium text-primary">
        Go to Home
      </Link>
    </main>
  )
}
