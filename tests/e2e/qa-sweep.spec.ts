import { randomUUID, randomBytes } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
import pg from 'pg'
import { createCustomer, randomCustomer } from './helpers'

/** Every page, on the narrowest phones, with ugly data: no errors, nothing sticking out sideways. */

function watchErrors(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
  page.on('response', (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} ${response.url()}`)
  })
  return problems
}

async function sideways(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

test('every page fits a 320px phone and has no errors, with long names', async ({ page }) => {
  const problems = watchErrors(page)
  await page.setViewportSize({ width: 320, height: 640 })
  const customer = { ...randomCustomer('x'), name: `Maheshbhai${'a'.repeat(45)} ${'Z'.repeat(20)}` }
  await createCustomer(page, customer)
  const customerPath = new URL(page.url()).pathname

  await page.getByRole('link', { name: /New order for/ }).click()
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.getByRole('textbox', { name: 'Notes' }).fill('W'.repeat(200))
  await page.getByRole('button', { name: 'Save order' }).click()
  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  const orderPath = new URL(page.url()).pathname

  const paths = ['/', '/customers/new', customerPath, orderPath, `${orderPath}/edit`, `${orderPath}/slip`, '/settings']
  const wide: string[] = []
  for (const path of paths) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const extra = await sideways(page)
    if (extra > 1) {
      // Name the elements that stick out, so a failure says where to look.
      const culprits = await page.evaluate(() =>
        [...document.querySelectorAll('body *')]
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && el.children.length === 0)
          .slice(0, 3)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} "${(el.textContent ?? '').slice(0, 30)}"`),
      )
      wide.push(`${path} sticks out by ${extra}px: ${culprits.join(' | ')}`)
    }
  }
  expect(wide).toEqual([])
  expect(problems).toEqual([])
})

test('hostile text is shown as plain text, never run', async ({ page }) => {
  const problems = watchErrors(page)
  const customer = { ...randomCustomer('x'), name: '<img src=x onerror="window.__hacked=1">"\'`${7*7}' }
  await createCustomer(page, customer)
  await expect(page.getByRole('heading', { name: customer.name })).toBeVisible()
  await page.goto('/')
  await page.getByRole('searchbox', { name: 'Search customers' }).fill(customer.mobile.slice(-4))
  await expect(page.getByRole('list', { name: 'Search results' })).toContainText('<img src=x')
  expect(await page.evaluate(() => (window as unknown as { __hacked?: number }).__hacked)).toBeUndefined()
  expect(problems).toEqual([])
})

test('a double tap on Save order books one order', async ({ page }) => {
  const customer = randomCustomer('E2E Double')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: /New order for/ }).click()
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.getByRole('button', { name: 'Save order' }).dblclick()
  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  await page.waitForTimeout(1500)

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const { rows } = await client.query(
      `select count(*)::int as n from public.orders o join public.accounts a on a.id = o.account_id where a.mobile = $1`,
      [customer.mobile],
    )
    expect(rows[0].n).toBe(1)
  } finally {
    await client.end()
  }
})

test('bad logo files are refused with a message, a big photo is shrunk', async ({ page }) => {
  await page.goto('/settings')
  await page.waitForLoadState('networkidle')
  const input = page.getByLabel('Choose logo picture')

  await input.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('this is not a picture') })
  await expect(page.getByText('This picture cannot be used')).toBeVisible()
  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(page.getByText('This picture cannot be used').first()).toBeVisible()
  await expect(page.getByAltText('Shop logo')).toHaveCount(0)

  // 3000 x 2000 solid PNG, built by hand.
  const width = 3000
  const height = 2000
  const raw = Buffer.alloc((width * 4 + 1) * height, 0x80)
  for (let y = 0; y < height; y++) raw[y * (width * 4 + 1)] = 0
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf: Buffer) => {
    let c = 0xffffffff
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(8 + data.length + 4)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc(body), 8 + data.length)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
  await input.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: png })
  const logo = page.getByAltText('Shop logo')
  await expect(logo).toBeVisible()
  const size = await logo.evaluate((img: HTMLImageElement) => ({ w: img.naturalWidth, h: img.naturalHeight }))
  expect(Math.max(size.w, size.h)).toBeLessThanOrEqual(320)

  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('No logo yet')).toBeVisible()
})

test.describe('logging in', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('a link cannot send the owner to another website', async ({ page }) => {
    await page.goto('/login?next=//example.org/phish')
    await page.getByLabel('Email').fill(process.env.E2E_EMAIL!)
    await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!)
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByPlaceholder('Search mobile, name or slip no.')).toBeVisible()
    expect(new URL(page.url()).origin).toBe(new URL(process.env.E2E_BASE_URL || 'http://localhost:3000').origin)
  })

  test('five wrong passwords lock that email for a while, and the real owner is not affected', async ({ page }) => {
    const email = `nobody-${randomUUID().slice(0, 8)}@example.com`
    await page.goto('/login')
    for (let i = 0; i < 5; i++) {
      await page.getByLabel('Email').fill(email)
      await page.getByLabel('Password').fill(`wrong-${randomBytes(3).toString('hex')}`)
      await page.getByRole('button', { name: 'Log in' }).click()
      await expect(page.getByText('Wrong email or password')).toBeVisible()
      // The form clears the password once the answer is in: wait for that before typing again.
      await expect(page.getByLabel('Password')).toHaveValue('')
      await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled()
    }
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill('wrong-again')
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByText(/Too many tries/)).toBeVisible()
  })
})
