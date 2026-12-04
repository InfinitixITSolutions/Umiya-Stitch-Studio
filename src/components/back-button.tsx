'use client'

import { ChevronLeftIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useGoBack } from '@/hooks/use-go-back'

/**
 * Back to the previous page of the app, or to `fallbackHref` when there is none.
 * The installed app on iPhone has no browser Back button, so every inner page needs this.
 */
export function BackButton({ fallbackHref }: { fallbackHref: string }) {
  const goBack = useGoBack(fallbackHref)
  return (
    <Button type="button" variant="ghost" size="icon" aria-label="Back" onClick={goBack}>
      <ChevronLeftIcon aria-hidden className="size-7" />
    </Button>
  )
}
