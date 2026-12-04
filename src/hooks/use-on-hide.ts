'use client'

import { useLayoutEffect, useRef } from 'react'

/**
 * Runs `callback` when the page is left. Next keeps recently visited pages mounted but
 * hidden, so a sheet that was open (or an error that was showing) when the user pressed
 * Back would still be there when they come back. Use it to close or clear such things.
 */
export function useOnHide(callback: () => void) {
  const latest = useRef(callback)
  useLayoutEffect(() => {
    latest.current = callback
  })
  useLayoutEffect(() => () => latest.current(), [])
}
