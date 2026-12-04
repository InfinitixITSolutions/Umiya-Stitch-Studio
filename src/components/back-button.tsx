'use client'

import { ChevronLeftIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'

type NavigationApi = { canGoBack?: boolean }

/**
 * Goes back like the phone's Back gesture when the previous page is in this app;
 * otherwise (page opened from a link or a fresh start) goes to `fallbackHref`.
 * The installed app on iPhone has no browser Back button, so every inner page needs this.
 */
export function BackButton({ fallbackHref }: { fallbackHref: string }) {
  const router = useRouter()

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Back"
      onClick={() => {
        const navigation = (window as Window & { navigation?: NavigationApi }).navigation
        if (navigation?.canGoBack) router.back()
        else router.push(fallbackHref)
      }}
    >
      <ChevronLeftIcon aria-hidden className="size-7" />
    </Button>
  )
}
