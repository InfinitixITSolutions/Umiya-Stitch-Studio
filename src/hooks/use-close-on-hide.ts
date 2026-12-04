'use client'

import { useLayoutEffect, useRef } from 'react'

/**
 * Calls `close` when the page is left. Next keeps recently visited pages mounted but
 * hidden, so a sheet that was open when the user pressed Back would still be open
 * when they come back. Pass the setter that closes it.
 */
export function useCloseOnHide(close: () => void) {
  const latest = useRef(close)
  useLayoutEffect(() => {
    latest.current = close
  })
  useLayoutEffect(() => () => latest.current(), [])
}
