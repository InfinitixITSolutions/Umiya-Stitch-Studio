'use client'

import { useRouter } from 'next/navigation'

type NavigationApi = { canGoBack?: boolean }

/**
 * Returns a function that goes back like the phone's Back gesture when the previous
 * page is in this app; otherwise (page opened from a link, or a fresh start) it goes
 * to `fallbackHref` in place of the current page.
 */
export function useGoBack(fallbackHref: string) {
  const router = useRouter()
  return () => {
    const navigation = (window as Window & { navigation?: NavigationApi }).navigation
    if (navigation?.canGoBack) router.back()
    else router.replace(fallbackHref)
  }
}
