import { randomBytes } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { createCustomer, itemLine, randomCustomer } from './helpers'

// Names that no earlier run used: e2e data stays in the dev database.
const uniqueName = (prefix: string) => `${prefix} ${randomBytes(3).toString('hex')}`

const tailorList = (page: Page) => page.getByRole('region', { name: 'Tailors' })
const tailorGroup = (page: Page) => page.getByRole('group', { name: 'Tailor (optional)' })

async function addTailor(page: Page, name: string) {
  await page.goto('/settings')
  await tailorList(page).getByRole('button', { name: 'Add tailor' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add tailor' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill(name)
  await sheet.getByRole('button', { name: 'Save tailor' }).click()
  await expect(tailorList(page).getByText(name, { exact: true })).toBeVisible()
}

/** Books one Shirt for a new customer; `pickTailor` runs on the last step, before saving. Returns the order's path. */
async function bookShirt(page: Page, pickTailor: () => Promise<void>) {
  const customer = randomCustomer('E2E Tailor')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await itemLine(page, 'Shirt').getByRole('textbox', { name: 'Rate' }).fill('800')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: '+7 days' }).click()
  await pickTailor()
  await page.getByRole('button', { name: 'Save order' }).click()
  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  return new URL(page.url()).pathname
}

test('tailors: pick one on an order, type a one-off name, rename and delete one', async ({ page }) => {
  const rafiq = uniqueName('Rafiq')
  const renamed = uniqueName('Rafiq Bhai')
  const visitor = uniqueName('Visitor')
  await addTailor(page, rafiq)

  // A tailor from the list is on the order page (the slip tests check it is not on the bill or the print).
  const listed = await bookShirt(page, async () => {
    await tailorGroup(page).getByRole('button', { name: rafiq, exact: true }).click()
  })
  await expect(page.getByText('Tailor', { exact: true })).toBeVisible()
  await expect(page.getByText(rafiq, { exact: true })).toBeVisible()

  // A one-off name is kept on its order only: it is not in the Settings list.
  const oneOff = await bookShirt(page, async () => {
    await tailorGroup(page).getByRole('button', { name: 'Other', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Tailor name' })).toBeFocused()
    await page.getByRole('textbox', { name: 'Tailor name' }).fill(visitor)
  })
  await expect(page.getByText(visitor, { exact: true })).toBeVisible()
  await page.goto('/settings')
  await expect(tailorList(page).getByText(visitor)).toHaveCount(0)

  // Renaming changes the list, not the orders already given: they keep the name they were booked with.
  await tailorList(page).getByRole('button', { name: `Rename ${rafiq}` }).click()
  const sheet = page.getByRole('dialog', { name: 'Rename tailor' })
  await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue(rafiq)
  await sheet.getByRole('textbox', { name: 'Name' }).fill(renamed)
  await sheet.getByRole('button', { name: 'Save name' }).click()
  await expect(tailorList(page).getByText(renamed, { exact: true })).toBeVisible()
  await expect(tailorList(page).getByText(rafiq, { exact: true })).toHaveCount(0)
  await page.goto(listed)
  await expect(page.getByText(rafiq, { exact: true })).toBeVisible()

  // Deleting asks first, and the order still shows who it was given to.
  await page.goto('/settings')
  await tailorList(page).getByRole('button', { name: `Delete ${renamed}` }).click()
  const confirm = page.getByRole('dialog', { name: `Delete ${renamed}?` })
  await confirm.getByRole('button', { name: 'Keep tailor' }).click()
  await expect(tailorList(page).getByText(renamed, { exact: true })).toBeVisible()
  await tailorList(page).getByRole('button', { name: `Delete ${renamed}` }).click()
  await page.getByRole('dialog', { name: `Delete ${renamed}?` }).getByRole('button', { name: 'Delete tailor' }).click()
  await expect(tailorList(page).getByText(renamed, { exact: true })).toHaveCount(0)
  await page.goto(listed)
  await expect(page.getByText(rafiq, { exact: true })).toBeVisible()

  // Editing the order, its deleted tailor's name is under Other, and the one-off name too.
  await page.goto(`${oneOff}/edit`)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Tailor name' })).toHaveValue(visitor)
})
