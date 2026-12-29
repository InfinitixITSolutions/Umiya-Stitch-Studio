# One-sheet Excel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Download Excel and the weekly backup give the owner one sheet with one row per order, in place of 12 table dumps.

**Architecture:** Three small server files with one job each: read (one SQL statement), decide what each row says (pure
functions), draw the workbook (ExcelJS). The JSON backup keeps its own reader. The weekly job uploads the JSON before it makes the sheet.

**Tech Stack:** Next.js 16.5 route handlers, TypeScript, `pg`, `exceljs` 4.4, Vitest 5, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-29-one-sheet-excel-design.md`

## Global Constraints

- One worksheet, named `Orders`. Columns in this order: Slip no., Customer, Mobile, Other mobile, Booked on, Delivery, Status, Items, Total ₹, Paid ₹, Balance due ₹, Refund due ₹, Payments, Measurements, Tailor, Notes.
- Money is never rounded. Measurements are worded by `displayValue`, separated by ` | `.
- File names do not change: `umiya-data-<date>.xlsx`, `umiya-backup-<date>.xlsx`.
- The JSON backup's content does not change.
- Reuse `formatRupees`, `isUnpriced`, `balanceLabel`, `displayValue`, `parseSnapshot`, `shopDateOf`, `STATUS_LABEL`, `PAYMENT_METHOD_LABEL`; do not write a second version of any.
- No migration, no new dependency.

## Review Focus

- A shop with no orders yet: the file opens, with headings and nothing under them (Task 2).
- Two pieces of the same garment for one person with different measurements: both blocks show, and the later one counts as the latest (Task 1).
- A person moved to another mobile after ordering: the order row keeps the order's mobile, a customer row has the new one (Task 3).
- Text over Excel's 32,767-letter cell limit: it is cut, and the file still opens (Task 2).
- A name or note that starts with `=`: shown as typed, never run as a formula (Task 2).

---

### Task 0: "Paid" on an order with no price (branch `fix-unpriced-badge`, from `main`)

**Files:**
- Modify: `src/components/balance-badge.tsx`, `src/components/order-list.tsx:106`, `src/components/due-list.tsx:54`, `src/lib/order-list.ts`, `src/server/orders.ts:9-93`
- Test: `tests/components/order-list.test.tsx`, `tests/db/order-list.test.ts`

**Interfaces:**
- Produces: `ListedOrder` and `DueOrder` have `totalPaise: number; paidPaise: number` in place of `balancePaise`. `BalanceBadge` takes only `{ totalPaise, paidPaise, className? }`, so a caller cannot leave the total out again.

- [ ] **Step 1: Failing tests.** `says the amount is not set on an order with no price, not that it is paid`: total 0, paid 0 → row has `Amount not set`, not `Paid`. `does not call an advance on an order with no price a refund`: total 0, paid 50000 → `Amount not set`, not `Refund due`. Database: `listOrders` and `listDueOrders` give `{ totalPaise: 0, paidPaise: 50000 }` for an unpriced order with a ₹500 advance.
- [ ] **Step 2: Run them, see them fail** on the text `Paid` / `Refund due ₹500`.
- [ ] **Step 3: Implement.** `listDueOrders` joins `public.order_totals` to `public.due_orders`; the view has no total and needs no migration.
- [ ] **Step 4: Unit and database tests, type check and lint pass. Commit.**

### Task 1: What each row says

**Files:**
- Create: `src/server/backup/sheet-data.ts` (types only, for now), `src/server/backup/sheet-rows.ts`
- Modify: `src/lib/dates.ts` (add `formatDate`)
- Test: `tests/unit/sheet-rows.test.ts`, `tests/unit/helpers.test.ts`

**Interfaces:**
- Produces:

```ts
// src/lib/dates.ts
export function formatDate(isoDate: string): string // "2026-12-05" → "5 Dec 2026"

// src/server/backup/sheet-data.ts
export type SheetItem = { personId: string; garmentTypeId: string | null; name: string; qty: number; ratePaise: number; notes: string; deliveredAt: string | null; snapshot: Snapshot | null }
export type SheetPayment = { amountPaise: number; method: PaymentMethod; paidOn: string; note: string }
export type SheetOrder = {
  slipNo: number; status: OrderStatus; mobile: string; altMobile: string | null; bookingDate: string; deliveryDate: string
  adjustmentPaise: number; fixedTotalPaise: number | null; tailorName: string | null; notes: string
  totalPaise: number; paidPaise: number; items: SheetItem[]; payments: SheetPayment[]
}
export type SheetPerson = {
  id: string; name: string; customerNo: number; removed: boolean; notes: string; mobile: string; altMobile: string | null
  current: { garmentTypeId: string; snapshot: Snapshot }[]
}
/** orders: newest slip first. people: by customer number. */
export type SheetData = { shopName: string; orders: SheetOrder[]; people: SheetPerson[] }

// src/server/backup/sheet-rows.ts
export type SheetRow = {
  status: string; tone: OrderStatus | 'customer'; slipNo: number | null; customer: string; mobile: string; altMobile: string | null
  bookingDate: string | null; deliveryDate: string | null; items: string
  totalPaise: number | null; unpriced: boolean; paidPaise: number | null; duePaise: number | null; refundPaise: number | null
  payments: string; measurements: { label: string; fields: string[] }[]; tailor: string; notes: string
}
export function sheetRows(data: SheetData): SheetRow[]
```

- [ ] **Step 1: Failing tests**, one per rule in the spec's column table, "Customer rows" and "The five rules", with the spec's exact strings. Include: every quarter with and without loose; `₹850.50`; a family order; one-total order with a stray adjustment prints neither price nor `Discount`; unpriced with an advance has no refund; cancelled with ₹500 paid; an older slip edited last gives a `Latest measurements` row; equal measurements give none; two shirts for one person.
- [ ] **Step 2: Run, see them fail.** Then implement, one group at a time.
- [ ] **Step 3: Pass, commit.**

### Task 2: The workbook

**Files:**
- Create: `src/server/backup/sheet-workbook.ts`
- Test: `tests/unit/sheet-workbook.test.ts`

**Interfaces:**
- Consumes: `sheetRows`, `SheetData`
- Produces: `export async function buildOrderSheet(data: SheetData, today: string): Promise<Buffer>`

- [ ] **Step 1: Failing tests** that read the bytes back with ExcelJS: one worksheet `Orders`; the 16 headings on row 3; rupees as numbers (`850.5`) with a format showing `.00` only when there are paise; mobiles as numbers; dates as dates; totals `SUBTOTAL(109,…)` with a stored result; frozen at 2 columns and 3 rows; filter over all rows; measurement lines broken only between fields; no orders; a 40,000-letter note cut to at most 32,767 and ending `… (see the app)`; `=1+1` stays text; row height at most 409.
- [ ] **Step 2: Run, see them fail; implement; pass; commit.**

### Task 3: Reading it in one statement

**Files:**
- Modify: `src/server/backup/sheet-data.ts`
- Test: `tests/db/sheet-data.test.ts`

**Interfaces:**
- Produces: `export async function readSheetData(db: DB): Promise<SheetData>`, which calls `db.query` exactly once.

- [ ] **Step 1: Failing database tests**: a family order with payments, a given piece, a one-off tailor and an alternate mobile equals what `getOrder` says about it; `db.query` is called once; a moved person; a removed person; an archived measurement field still has its label; the older-slip-edited-last case end to end through `sheetRows`.
- [ ] **Step 2: Run, see them fail; implement with `json_agg` in one `select`; pass; commit.**

### Task 4: Use it, and keep the backup safe from it

**Files:**
- Modify: `src/server/backup/export.ts` (`exportAll` → `exportJson`; remove `toWorkbook`; add `exportSheet`), `src/server/backup/run.ts`, `src/server/backup/download.ts`, `src/app/api/export/route.ts`, `src/app/api/cron/backup/route.ts`, `src/app/(app)/settings/page.tsx:63`, `src/app/(app)/settings/download-excel.tsx` (comment), `docs/DEPLOY.md:117-118`
- Test: `tests/unit/backup-route.test.ts`, `tests/unit/export-route.test.ts`, `tests/db/export.test.ts`, `tests/e2e/excel-download.spec.ts`

**Interfaces:**
- Produces: `exportJson(db): Promise<{ json: string; counts: Record<string, number> }>`, `exportSheet(db): Promise<Buffer>`. `BackupDeps` has `exportJson` and `exportSheet` in place of `exportAll`; `ExcelDownloadDeps` has `exportSheet: () => Promise<Buffer>`.

- [ ] **Step 1: Failing tests**: the JSON is uploaded before `exportSheet` is called; when `exportSheet` throws, and when only the second upload throws, the answer is 200 and the run is recorded `{ ok: true, file_name: '…json', error: 'The Excel was not saved: <reason>' }`; when old files also cannot be removed, both notes are kept; when the JSON fails, `exportSheet` is never called and the run is `ok: false`.
- [ ] **Step 2: Run, see them fail; implement; update the e2e and database tests to the one sheet.**
- [ ] **Step 3: Settings text:** `Download every order as one Excel sheet any time, with customers, payments and measurements.`
- [ ] **Step 4: Everything passes: unit, database, type check, lint, build. Open a real file in Excel and look. Commit.**
