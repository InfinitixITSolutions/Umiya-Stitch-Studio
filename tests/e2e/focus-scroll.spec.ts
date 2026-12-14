import { expect, test } from '@playwright/test'
import { createCustomer, garmentRow, randomCustomer } from './helpers'

/** About what is left above a phone's keypad: the screen is short, so the page has to scroll. */
const ABOVE_KEYPAD = { width: 412, height: 420 }

test('Enter moves to the next measurement and brings it into view', async ({ page }) => {
  await page.setViewportSize(ABOVE_KEYPAD)
  await createCustomer(page, randomCustomer('E2E Scroll'))
  await garmentRow(page, 'Pant').click()
  await expect(page.getByRole('heading', { name: 'Pant', exact: true })).toBeVisible()

  const labels = ['Length', 'Waist', 'Seat', 'Thigh', 'Knee', 'Bottom', 'Rise']
  await page.getByRole('textbox', { name: labels[0], exact: true }).click()

  for (const label of labels.slice(1)) {
    await page.keyboard.type('30')
    await page.keyboard.press('Enter')
    const field = page.getByRole('textbox', { name: label, exact: true })
    await expect(field).toBeFocused()

    // The smooth scroll starts after a short wait for the keypad: poll until it has settled.
    await expect
      .poll(
        () =>
          field.evaluate((el) => {
            const box = el.getBoundingClientRect()
            const inView = box.top >= 0 && box.bottom <= innerHeight
            const middle = Math.abs(box.top + box.height / 2 - innerHeight / 2) < 80
            const atPageEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2
            return inView && (middle || atPageEnd)
          }),
        { message: `${label} should be in view, in the middle or at the end of the page` },
      )
      .toBe(true)
  }
})
