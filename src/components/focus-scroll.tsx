'use client'

import { useEffect } from 'react'

/** A phone's keypad takes a moment to open; scrolling before it has shrinks nothing and lands wrong. */
const KEYPAD_DELAY_MS = 250

/** Fields that bring up a keypad. Buttons, checkboxes and the like keep the page where it is. */
const TYPED_INPUT = /^(text|search|tel|email|url|password|number|date|time)$/

function takesTyping(target: EventTarget | null): target is HTMLElement {
  if (target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && TYPED_INPUT.test(target.type)
}

/**
 * Whenever a field gets the focus (a tap, Tab, or Enter moving on to the next one),
 * brings it to the middle of the screen so it is not left under the keypad.
 * Renders nothing; mount it once.
 */
export function FocusScroll() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined

    function onFocus(event: FocusEvent) {
      const field = event.target
      if (!takesTyping(field)) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        // The focus may have moved on while the keypad opened.
        if (document.activeElement === field) field.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }, KEYPAD_DELAY_MS)
    }

    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('focusin', onFocus)
      clearTimeout(timer)
    }
  }, [])

  return null
}
