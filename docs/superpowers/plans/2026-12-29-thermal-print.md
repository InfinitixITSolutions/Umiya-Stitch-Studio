# Thermal Print Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The bill and the measurement sheet print at a readable size on an 80 mm or 58 mm roll, in a text size the owner picks.

**Architecture:** Two new columns on `shop_settings`. One module, `src/lib/slip-paper.ts`, holds every size and the page rule.
The roll slips are components of their own beside the A5 ones, which keep their markup; both take their money lines from one function.

**Tech Stack:** Next.js 16.5, React 19, Tailwind 4, `pg`, Vitest, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-29-thermal-print-design.md`

## Global Constraints

- A5 is the default paper and prints exactly as before: `@page { size: A5; margin: 8mm; }`.
- Large is the default text size.
- Label/value sizes: 10/16, 12/22, 14/28 pt. Printed width 72 mm and 48 mm.
- Measurements are worded by `displayValue`, money by `formatRupees`.
- The migration must run on the live database before the code is deployed.

## Review Focus

- A long choice ("Mandarin collar") beside numbers: it takes the whole row and no word is cut (Task 3).
- An order with one short piece: the page is never wider than it is long, so a driver does not turn it sideways (Task 1).
- Switching between Bill and Measurements: the page length follows the slip on the screen (Task 3, browser).
- An order with no price, a refund due, or one total: the roll bill says the same as the A5 bill (Task 3).
- Several people on one order: each piece names its person on the roll too (Task 3).

---

### Task 1: The setting and the sizes

**Files:**
- Create: `db/migrations/20261229000013_slip_paper.sql`, `src/lib/slip-paper.ts`
- Modify: `src/server/settings.ts`, `src/app/(app)/settings/actions.ts`
- Test: `tests/unit/slip-paper.test.ts`, `tests/db/settings.test.ts`

**Interfaces:**
- Produces:

```ts
export const SLIP_PAPERS = ['a5', '80mm', '58mm'] as const
export type SlipPaper = (typeof SLIP_PAPERS)[number]
export type RollPaper = Exclude<SlipPaper, 'a5'>
export const SLIP_TEXT_SIZES = ['normal', 'large', 'xlarge'] as const
export type SlipTextSize = (typeof SLIP_TEXT_SIZES)[number]
export const PRINTED_WIDTH_MM: Record<RollPaper, number>            // 72, 48
export type RollText = { label: number; value: number; body: number; title: number } // pt
export const ROLL_TEXT: Record<SlipTextSize, RollText>
export function valuesPerRow(paper: RollPaper, size: SlipTextSize): 1 | 2
export function takesWholeRow(paper: RollPaper, shown: string): boolean // longer than 7 characters, 6 on 58 mm
export function pageRule(paper: SlipPaper, heightPx: number): string
// SlipSettings gains: paper: SlipPaper; textSize: SlipTextSize
// actions: setSlipPaperAction(paper), setSlipTextSizeAction(size): Promise<ActionResult<null>>
```

- [ ] **Step 1: Failing tests.** `pageRule('a5', 500)` is `@page { size: A5; margin: 8mm; }`; an 80 mm page is 80 mm wide with 4 mm sides and long enough for the slip plus its margins; a 40 px slip gives a page longer than 80 mm; the six `valuesPerRow` answers of the spec table; `takesWholeRow` is false for `140.25+` on 80 mm and true on 58 mm, and true for `Mandarin collar`. Database: a new shop has `a5` and `large`; `slip_paper = '70mm'` is refused.
- [ ] **Step 2: Run them, see them fail.**
- [ ] **Step 3: Implement.** Columns `slip_paper text not null default 'a5'` and `slip_text_size text not null default 'large'`, each with a check.
- [ ] **Step 4: Tests pass. Commit.**

### Task 2: Picking them in Settings

**Files:**
- Create: `src/app/(app)/settings/slip-paper-picker.tsx`
- Modify: `src/app/(app)/settings/page.tsx`, `src/app/(app)/settings/slip-toggles.tsx` (the Print hint no longer says A5)
- Test: `tests/components/settings.test.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces: `<SlipPaperPicker paper={SlipPaper} textSize={SlipTextSize} />`

- [ ] **Step 1: Failing tests.** With A5 there is no `Text size` group; tapping `80 mm` presses it at once, calls `setSlipPaperAction('80mm')` and shows the group with `Large` pressed; a failed save goes back and shows the error.
- [ ] **Step 2: See them fail. Step 3: Implement** with `useOptimistic` and a save queue, like `slip-toggles.tsx`. **Step 4: Pass. Commit.**

### Task 3: The roll slips

**Files:**
- Create: `src/app/(app)/orders/[orderId]/slip/roll-slip.tsx`, `src/app/(app)/orders/[orderId]/slip/slip-content.ts`
- Modify: `src/app/(app)/orders/[orderId]/slip/slip-view.tsx`
- Test: `tests/components/slip.test.tsx`, `tests/e2e/slip.spec.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `slip-content.ts`: `namesOn(order)`, `measuredPieces(order)`, `moneyLines(order)`, used by both layouts. `roll-slip.tsx`: `RollBill`, `RollMeasurements`, with the same `aria-label`s as on A5 (`Slip`, `Measurement sheet`).

- [ ] **Step 1: Failing tests.** On a roll: values at 22 pt and labels at 12 pt in Large, two columns on 80 mm and one on 58 mm; the long choice spans the row; no grey classes; the bill's text for the discount, refund, unpriced and one-total orders; the person on each piece; the A5 rule and markup unchanged. Browser: print to PDF on 80 mm and check one page, 80 mm wide, for the bill and for the sheet.
- [ ] **Step 2: See them fail. Step 3: Implement.** Measure the slip with a `ResizeObserver` and put `pageRule(paper, height)` in the style tag.
- [ ] **Step 4: All unit, database and browser tests, type check, lint and build pass. Look at the PDFs. Commit.**
