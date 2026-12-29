import 'server-only'
import ExcelJS from 'exceljs'
import { formatDate } from '@/lib/dates'
import type { SheetData } from './sheet-data'
import { sheetRows, type SheetRow } from './sheet-rows'

/** The columns in order, with their width in letters. */
const COLUMNS = [
  { key: 'slipNo', heading: 'Slip no.', width: 9 },
  { key: 'customer', heading: 'Customer', width: 25 },
  { key: 'mobile', heading: 'Mobile', width: 13 },
  { key: 'altMobile', heading: 'Other mobile', width: 14 },
  { key: 'booked', heading: 'Booked on', width: 13 },
  { key: 'delivery', heading: 'Delivery', width: 13 },
  { key: 'status', heading: 'Status', width: 20 },
  { key: 'items', heading: 'Items', width: 33 },
  { key: 'total', heading: 'Total ₹', width: 12 },
  { key: 'paid', heading: 'Paid ₹', width: 12 },
  { key: 'due', heading: 'Balance due ₹', width: 16 },
  { key: 'refund', heading: 'Refund due ₹', width: 15 },
  { key: 'payments', heading: 'Payments', width: 34 },
  { key: 'measurements', heading: 'Measurements', width: 60 },
  { key: 'tailor', heading: 'Tailor', width: 14 },
  { key: 'notes', heading: 'Notes', width: 30 },
] as const
type Key = (typeof COLUMNS)[number]['key']

const col = (key: Key) => COLUMNS.findIndex((column) => column.key === key) + 1
const MONEY: ReadonlySet<Key> = new Set<Key>(['total', 'paid', 'due', 'refund'])
/** Text after a right-aligned amount would touch it. */
const INDENTED: ReadonlySet<Key> = new Set<Key>(['payments'])

/** Title, totals, headings; the rows start under them. */
const HEAD_ROW = 3

/** Excel's own limits: a longer cell keeps the file from opening, a taller row is refused. */
const MAX_CELL_LETTERS = 32_000
const MAX_ROW_POINTS = 409
const LINE_POINTS = 15

/** Letters in one line of measurements, a little under the column's width. */
const MEASURE_LINE = 56
const INDENT = '    '

const FILL: Record<SheetRow['tone'], string> = {
  booked: 'FFE0F2FE',
  ready: 'FFDCFCE7',
  delivered: 'FFF1F5F9',
  cancelled: 'FFF1F5F9',
  customer: 'FFFEF9C3',
}
const INK = 'FF18181B'
const GREY = 'FFA1A1AA'

const font = (over: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: 'Calibri', size: 11, color: { argb: INK }, ...over })
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })

/** 1,25,000 grouping, with paise when there are any: they are never rounded away. */
function moneyFormat(hasPaise: boolean): string {
  const paise = hasPaise ? '.00' : ''
  return `[>=10000000]##\\,##\\,##\\,##0${paise};[>=100000]##\\,##\\,##0${paise};##,##0${paise}`
}

/** A calendar date as Excel keeps it: midnight, with no time zone to move it by a day. */
const excelDate = (isoDate: string | null) => (isoDate === null ? null : new Date(`${isoDate}T00:00:00Z`))

function clip(text: string): string {
  const more = '… (see the app)'
  return text.length > MAX_CELL_LETTERS ? text.slice(0, MAX_CELL_LETTERS - more.length) + more : text
}

/**
 * The shop's data as one sheet: a row per order, newest slip first, then customers with something no
 * order shows. `today` is the shop's date.
 */
export async function buildOrderSheet(data: SheetData, today: string): Promise<Buffer> {
  const rows = sheetRows(data)
  const workbook = new ExcelJS.Workbook()
  workbook.creator = data.shopName
  workbook.created = new Date()
  const sheet = workbook.addWorksheet('Orders', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: HEAD_ROW }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HEAD_ROW}:${HEAD_ROW}` },
  })
  sheet.columns = COLUMNS.map(({ width }) => ({ width }))

  // With no rows the ranges still take in one empty row, so they never run backwards.
  const lastRow = HEAD_ROW + Math.max(rows.length, 1)
  writeTop(sheet, data.shopName, today, rows, lastRow)
  sheet.autoFilter = { from: { row: HEAD_ROW, column: 1 }, to: { row: lastRow, column: COLUMNS.length } }
  rows.forEach((row, index) => writeRow(sheet.getRow(HEAD_ROW + 1 + index), row))

  return Buffer.from(await workbook.xlsx.writeBuffer())
}

function writeTop(sheet: ExcelJS.Worksheet, shopName: string, today: string, rows: SheetRow[], lastRow: number) {
  const title = sheet.getCell('A1')
  title.value = `${shopName}: all orders`
  title.font = font({ bold: true, size: 16 })
  const about = sheet.getCell('A2')
  about.value = `Downloaded ${formatDate(today)} · Newest slip first · + means loose`
  about.font = font({ color: { argb: 'FF71717A' } })

  const label = sheet.getCell(2, col('paid'))
  label.value = 'Total'
  label.font = font({ bold: true })
  label.alignment = { horizontal: 'right' }
  for (const [key, amounts] of [
    ['due', rows.map((row) => row.duePaise ?? 0)],
    ['refund', rows.map((row) => row.refundPaise ?? 0)],
  ] as const) {
    const cell = sheet.getCell(2, col(key))
    const letter = sheet.getColumn(col(key)).letter
    // 109 adds up only the rows a filter leaves showing. The result is kept too, for viewers that do not calculate.
    cell.value = { formula: `SUBTOTAL(109,${letter}${HEAD_ROW + 1}:${letter}${lastRow})`, result: amounts.reduce((sum, paise) => sum + paise, 0) / 100 }
    cell.numFmt = moneyFormat(amounts.some((paise) => paise % 100 !== 0))
    cell.font = font({ bold: true })
  }

  COLUMNS.forEach(({ key, heading }, index) => {
    const cell = sheet.getCell(HEAD_ROW, index + 1)
    cell.value = heading
    cell.font = font({ bold: true, color: { argb: 'FFFFFFFF' } })
    cell.fill = fill('FF1F3A5F')
    cell.alignment = { vertical: 'middle', horizontal: MONEY.has(key) ? 'right' : 'left', indent: INDENTED.has(key) ? 1 : 0 }
  })
  sheet.getRow(HEAD_ROW).height = 24
}

function writeRow(target: ExcelJS.Row, row: SheetRow) {
  const color = { argb: row.tone === 'cancelled' ? GREY : INK }
  const blocks = row.measurements.map(({ label, fields }) => ({ label: `${label}: `, text: wrapFields(`${label}: `, fields) }))
  const measured = blocks.map(({ label, text }) => label + text).join('\n')
  const text: Partial<Record<Key, string>> = {
    customer: row.customer,
    status: row.status,
    items: row.items,
    payments: row.payments,
    tailor: row.tailor,
    notes: row.notes,
  }
  const money: Partial<Record<Key, number | null>> = {
    total: row.unpriced ? null : row.totalPaise,
    paid: row.paidPaise,
    due: row.duePaise,
    refund: row.refundPaise,
  }

  for (const { key } of COLUMNS) {
    const cell = target.getCell(col(key))
    cell.font = font({ color })
    cell.alignment = { vertical: 'top', wrapText: true, horizontal: MONEY.has(key) ? 'right' : 'left', indent: INDENTED.has(key) ? 1 : 0 }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFD4D4D8' } } }
    if (text[key]) cell.value = clip(text[key])
    const paise = money[key]
    if (typeof paise === 'number') {
      cell.value = paise / 100
      cell.numFmt = moneyFormat(paise % 100 !== 0)
    }
  }

  target.getCell(col('slipNo')).value = row.slipNo
  // Numbers, so that typing the ten digits in Find gets to them.
  for (const [key, mobile] of [['mobile', row.mobile], ['altMobile', row.altMobile]] as const) {
    const cell = target.getCell(col(key))
    cell.value = mobile ? Number(mobile) : null
    cell.numFmt = '0'
  }
  for (const [key, date] of [['booked', row.bookingDate], ['delivery', row.deliveryDate]] as const) {
    const cell = target.getCell(col(key))
    cell.value = excelDate(date)
    cell.numFmt = 'dd mmm yyyy'
  }
  if (row.unpriced) target.getCell(col('total')).value = 'Not priced'
  target.getCell(col('status')).fill = fill(FILL[row.tone])
  if (row.duePaise) target.getCell(col('due')).font = font({ bold: true, color: { argb: 'FFB91C1C' } })
  if (row.refundPaise) target.getCell(col('refund')).font = font({ bold: true, color: { argb: 'FF7C3AED' } })

  if (measured.length > MAX_CELL_LETTERS) target.getCell(col('measurements')).value = clip(measured)
  else if (measured) {
    target.getCell(col('measurements')).value = {
      richText: blocks.flatMap(({ label, text }, index) => [
        { text: (index > 0 ? '\n' : '') + label, font: font({ bold: true, color }) },
        { text, font: font({ color }) },
      ]),
    }
  }

  const lineCount = Math.max(...COLUMNS.map(({ key, width }) => linesNeeded(key === 'measurements' ? measured : (text[key] ?? ''), width)))
  target.height = Math.min(lineCount * LINE_POINTS + 5, MAX_ROW_POINTS)
}

/** "Length 28.25 | Shoulder 18 | …" over as many lines as it takes: a label is never parted from its number. */
function wrapFields(label: string, fields: string[]): string {
  const lines: string[] = []
  let line = ''
  let room = MEASURE_LINE - label.length
  for (const field of fields) {
    const longer = line ? `${line} | ${field}` : field
    if (line && longer.length > room) {
      lines.push(line)
      line = field
      room = MEASURE_LINE - INDENT.length
    } else line = longer
  }
  return [...lines, line].join(`\n${INDENT}`)
}

/** Lines a text takes in a column. Excel does not set a row's height by itself in a file made elsewhere. */
function linesNeeded(text: string, width: number): number {
  return text.split('\n').reduce((count, line) => count + Math.max(1, Math.ceil(line.length / width)), 0)
}
