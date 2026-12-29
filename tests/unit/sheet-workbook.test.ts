// @vitest-environment node
import ExcelJS from 'exceljs'
import type { Snapshot } from '@/lib/measurement-values'
import type { SheetData, SheetOrder, SheetPerson } from '@/server/backup/sheet-data'
import { buildOrderSheet } from '@/server/backup/sheet-workbook'

const HEADINGS = [
  'Slip no.', 'Customer', 'Mobile', 'Other mobile', 'Booked on', 'Delivery', 'Status', 'Items',
  'Total ₹', 'Paid ₹', 'Balance due ₹', 'Refund due ₹', 'Payments', 'Measurements', 'Tailor', 'Notes',
]
const LABELS = ['Length', 'Shoulder', 'Sleeve', 'Chest', 'Stomach', 'Seat', 'Collar']
const shirt: Snapshot = {
  garment: 'Shirt',
  fields: LABELS.map((label, i) => ({ id: `f-${i}`, label, type: 'number', value: { v: 20.25 + i / 4, loose: label === 'Stomach' } })),
}
const person = (over: Partial<SheetPerson> = {}): SheetPerson => ({
  id: 'p-1', name: 'Ramesh Patel', customerNo: 101, removed: false, notes: '', mobile: '9876500001', altMobile: null, current: [], ...over,
})
const order = (over: Partial<SheetOrder> = {}): SheetOrder => ({
  slipNo: 1752, status: 'booked', mobile: '9876500001', altMobile: '9876500011', bookingDate: '2026-12-28', deliveryDate: '2027-01-08',
  adjustmentPaise: 0, fixedTotalPaise: null, tailorName: 'Mahesh', notes: '', totalPaise: 85050, paidPaise: 40000,
  items: [{ personId: 'p-1', garmentTypeId: 'g-1', name: 'Shirt', qty: 1, ratePaise: 85050, notes: '', deliveredAt: null, snapshot: shirt }],
  payments: [], ...over,
})

/** The sheet as a spreadsheet program would read it from the file's bytes. */
async function open(data: Partial<SheetData> = {}) {
  const file = await buildOrderSheet({ shopName: 'Umiya Cutpiece', orders: [order()], people: [person()], ...data }, '2026-12-29')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(file as unknown as ArrayBuffer)
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['Orders'])
  const sheet = workbook.worksheets[0]
  const column = (heading: string) => HEADINGS.indexOf(heading) + 1
  /** A cell by its heading; row 1 is the first order. */
  return { sheet, cell: (row: number, heading: string) => sheet.getCell(3 + row, column(heading)), top: (heading: string) => sheet.getCell(2, column(heading)) }
}

it('is one sheet with a title, plain headings, a filter and headings that stay in view', async () => {
  const { sheet } = await open({ orders: [order(), order({ slipNo: 1751 })] })
  expect(sheet.getCell('A1').value).toBe('Umiya Cutpiece: all orders')
  expect(sheet.getCell('A2').value).toBe('Downloaded 29 Dec 2026 · Newest slip first · + means loose')
  expect((sheet.getRow(3).values as unknown[]).slice(1)).toEqual(HEADINGS)
  expect(sheet.autoFilter).toBe('A3:P5')
  expect(sheet.views[0]).toMatchObject({ state: 'frozen', xSplit: 2, ySplit: 3 })
})

it('keeps numbers, mobiles and dates as what they are, so they sort, add up and can be found', async () => {
  const { cell } = await open()
  expect(cell(1, 'Slip no.').value).toBe(1752)
  expect(cell(1, 'Mobile').value).toBe(9876500001)
  expect(cell(1, 'Other mobile').value).toBe(9876500011)
  expect(cell(1, 'Booked on').value).toEqual(new Date('2026-12-28T00:00:00Z'))
  expect(cell(1, 'Delivery').value).toEqual(new Date('2027-01-08T00:00:00Z'))
  expect(cell(1, 'Tailor').value).toBe('Mahesh')
})

it('gives money in rupees to the paisa, and shows paise only when there are any', async () => {
  const { cell } = await open()
  expect(cell(1, 'Total ₹').value).toBe(850.5)
  expect(cell(1, 'Total ₹').numFmt).toContain('.00')
  expect(cell(1, 'Paid ₹').value).toBe(400)
  expect(cell(1, 'Paid ₹').numFmt).not.toContain('.00')
  expect(cell(1, 'Balance due ₹').value).toBe(450.5)
  expect(cell(1, 'Refund due ₹').value).toBeNull()
})

it('says Not priced in place of a total of 0', async () => {
  const { cell } = await open({ orders: [order({ totalPaise: 0, paidPaise: 0 })] })
  expect(cell(1, 'Total ₹').value).toBe('Not priced')
  expect(cell(1, 'Paid ₹').value).toBe(0)
  expect(cell(1, 'Balance due ₹').value).toBeNull()
})

it('totals what is due and what is to refund apart, over the rows a filter leaves showing', async () => {
  const { top } = await open({ orders: [order(), order({ slipNo: 1751, totalPaise: 100000, paidPaise: 120000 }), order({ slipNo: 1750 })] })
  expect(top('Balance due ₹').value).toEqual({ formula: 'SUBTOTAL(109,K4:K6)', result: 901 })
  expect(top('Refund due ₹').value).toEqual({ formula: 'SUBTOTAL(109,L4:L6)', result: 200 })
})

it('separates measurements with | and breaks lines only between them', async () => {
  const { cell } = await open()
  const text = cell(1, 'Measurements').text
  expect(text).toBe('Shirt: Length 20.25 | Shoulder 20.5 | Sleeve 20.75\n    Chest 21 | Stomach 21.25+ | Seat 21.5 | Collar 21.75')
  const { richText } = cell(1, 'Measurements').value as ExcelJS.CellRichTextValue
  expect(richText.map((run) => run.font?.bold ?? false)).toEqual([true, false])
})

it('puts customers with no order under the orders, with blank order cells', async () => {
  const { cell } = await open({ people: [person(), person({ id: 'p-2', name: 'New', customerNo: 102, current: [{ garmentTypeId: 'g-1', snapshot: shirt }] })] })
  expect(cell(2, 'Customer').value).toBe('New (#102)')
  expect(cell(2, 'Status').value).toBe('No order yet')
  for (const heading of ['Slip no.', 'Booked on', 'Items', 'Total ₹', 'Paid ₹', 'Balance due ₹', 'Notes']) expect(cell(2, heading).value).toBeNull()
  expect(cell(2, 'Measurements').text).toContain('Length 20.25')
})

it('opens with only headings when the shop has no orders yet', async () => {
  const { sheet, top } = await open({ orders: [], people: [] })
  expect(sheet.getCell('A3').value).toBe('Slip no.')
  expect(sheet.getCell('A4').value).toBeNull()
  // One empty row: a range that ran backwards would take in the headings.
  expect(top('Balance due ₹').value).toMatchObject({ formula: 'SUBTOTAL(109,K4:K4)' })
})

it('shows text that looks like a formula as it was typed', async () => {
  const { cell } = await open({ orders: [order({ notes: '=1+1' })], people: [person({ name: '=HYPERLINK("x")' })] })
  expect(cell(1, 'Notes').value).toBe('=1+1')
  expect(cell(1, 'Customer').value).toBe('=HYPERLINK("x") (#101)')
})

it('cuts text that is longer than a cell can hold, which would keep the file from opening', async () => {
  const long: Snapshot = { garment: 'Shirt', fields: [{ id: 'f', label: 'Style', type: 'text', value: { t: 'x'.repeat(40_000) } }] }
  const { cell } = await open({ orders: [order({ notes: 'n'.repeat(40_000), items: [{ ...order().items[0], snapshot: long }] })] })
  for (const heading of ['Notes', 'Measurements']) {
    expect(cell(1, heading).text.length).toBeLessThanOrEqual(32_767)
    expect(cell(1, heading).text).toMatch(/… \(see the app\)$/)
  }
})

it('makes a row tall enough for its lines, within what Excel allows', async () => {
  const items = (n: number) => Array.from({ length: n }, () => order().items[0])
  const { sheet } = await open({ orders: [order({ items: items(1) }), order({ items: items(3) }), order({ items: items(50) })] })
  // Two lines of measurements per shirt.
  expect(sheet.getRow(4).height).toBeGreaterThanOrEqual(2 * 15)
  expect(sheet.getRow(5).height).toBeGreaterThanOrEqual(6 * 15)
  expect(sheet.getRow(6).height).toBe(409)
})
