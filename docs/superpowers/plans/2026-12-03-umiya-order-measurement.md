# Umiya Stitch Studio Order & Measurement App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-first web app that replaces Umiya Stitch Studio's paper slip book: customers by mobile (with family members), dynamic per-garment measurements, orders with auto slip numbers, part payments, and a weekly Drive backup.

**Architecture:** Next.js App Router on Vercel, Supabase Postgres + Auth. Every rule that must be atomic (slip number, totals, snapshots, payment audit) is a Postgres function or view; Next.js server actions call them through the Supabase client under Row Level Security. Pure helpers in `src/lib` hold the shop notation (39½+), mobile and money logic, and are unit-tested.

**Tech Stack:** Node 24 LTS, npm, Next.js (latest stable, App Router, TypeScript strict), Tailwind CSS, shadcn/ui (incl. Drawer, Sonner), `@supabase/ssr` + `@supabase/supabase-js`, Zod, React Hook Form, date-fns, Vitest + Testing Library, `pg` (DB tests), Playwright, `exceljs`, `googleapis`, `html-to-image`, Supabase CLI via `npx supabase`.

**Spec:** `docs/superpowers/specs/2026-12-03-umiya-order-measurement-design.md`

## Before you start (needs a person)

- Two Supabase projects in the Infinitix org: `umiya-dev` (tests, development) and `umiya-prod`. Free tier allows 2 active free projects per org; if Grevity's dev project already uses a slot, Infinitix must free one or pay.
- `.env.local` and `.env.test.local` filled from `.env.example` (Task 1). Dev DB connection string = Supabase → Connect → Direct connection (session mode), as `TEST_DATABASE_URL`.
- An owner user in `umiya-dev` (Auth → Add user) for e2e: `E2E_EMAIL`, `E2E_PASSWORD`; then run `insert into shop_members(user_id, role) values ('<uid>', 'owner');`.
- Google Drive backup (Task 15): a Google OAuth client and a refresh token for the Infinitix Google account with scope `https://www.googleapis.com/auth/drive.file`, and a Drive folder id. **Deviation from spec 6.4:** the spec says "service account"; service accounts have no Drive storage quota outside a Workspace Shared Drive, so this plan uses the Infinitix account's OAuth refresh token instead.

## Global Constraints

- Phone first: design at 360–430 px wide, portrait. Desktop must work but is not the target.
- Tap targets ≥ 44×44 px. The main action of each screen sits in a sticky bottom bar within thumb reach.
- All inputs use font-size ≥ 16 px (stops iOS zooming on focus). Mobile fields `inputMode="tel"`, measurements and money `inputMode="decimal"`.
- Every save: button shows pending state and ignores repeat taps; success → toast; failure → toast "Not saved. Check internet and try again." and all typed data stays on screen. No silent failures. No `window.confirm`/`alert`; confirmations use a bottom sheet.
- Loading shows skeletons, never a blank screen. Every screen has its own URL so the phone's back button works.
- Money is integer paise in DB and code; shown as en-IN rupees: `₹1,250`, `₹1,25,000`, `₹1,250.50`.
- Measurements stored as `{ "v": number, "loose": boolean }`; shown in shop notation: `39½`, `19½+`, `14¼`, `14¾`.
- Mobile stored as 10 digits `^[6-9][0-9]{9}$`; shown `98250 12345`.
- Dates shown like `Thu, 10 Dec`; overdue delivery in red, today in amber.
- UI copy in plain English. Errors say what to do, next to the field.
- Slip numbers start at **1745**; only move forward; gaps allowed.
- Garment seed order: Shirt, Pant, Blazer, Koti, Kurta, Jodhpuri, Indo-western, Safari. Pant fields: Length, Waist, Seat, Thigh, Knee, Bottom, Rise. Shirt fields: Length, Shoulder, Sleeve, Chest, Stomach, Seat, Collar. Other garments: Length.
- Referenced garments, fields and people are archived (`archived_at`), never deleted.
- Secrets only in env vars; `.env*` git-ignored except `.env.example`. Service-role key only in `src/server/**` files that `import "server-only"`.
- Accent colour: Umiya red `#C62828` on white; body text near-black. Icons: lucide-react.
- Nothing is sent to the customer. No karigar login in v1.

## Review Focus

1. **Double tap on Save / slow network retry** → must create one order, not two. Owned by Task 5 (`client_ref` idempotency test) and Task 8 (`SubmitButton` ignores repeat taps).
2. **Mobile typed as `+91 98250 12345`, `098250 12345`, `98250-12345`** → must find/attach to the same customer, never create a second account. Owned by Task 2 (`normalizeMobile`, `classifyQuery` tests) and Task 9 (new-customer e2e with `+91` input).
3. **Field renamed or re-measured after an order** → the old order still shows the old label and value. Owned by Task 5 (snapshot test).
4. **Save fails (internet drops, session expired) mid-order** → typed order is kept and can be retried; draft survives a page reload. Owned by Task 11 (failed-save component test, draft restore test).
5. **Search text with `%`, `_` or `'`** → treated as plain characters, no SQL error, no match-everything. Owned by Task 6 (search escaping test).

---

## File Structure

```
supabase/migrations/
  20261203000001_schema.sql          tables, enums, sequences, indexes
  20261203000002_rls.sql             is_shop_member(), policies, grants
  20261203000003_seed.sql            shop_settings row, garments, fields
  20261203000004_customers.sql       create_customer, add_person, save_measurements, move_person, person_current_measurements
  20261203000005_orders.sql          create_order, update_order, order_totals, status/payment fns, set_slip_start
  20261203000006_read_models.sql     search_customers, person_orders, due_orders
  20261203000007_settings.sql        reorder_garments, reorder_fields
src/
  proxy.ts                           auth guard (Next 16+; name it middleware.ts on older Next)
  lib/                               pure, unit-tested
    measure.ts  mobile.ts  money.ts  query.ts  dates.ts
    action-result.ts  order-schema.ts  order-draft.ts  backup-status.ts  share-slip.ts
  server/                            server-only data access
    supabase.ts  admin.ts  customers.ts  orders.ts  settings.ts
    backup/export.ts  backup/drive.ts  backup/prune.ts
  types/database.ts                  generated by `npm run db:types`
  components/ui/*                    shadcn
  components/
    bottom-nav.tsx  submit-button.tsx  confirm-sheet.tsx  measure-input.tsx
    money-input.tsx  balance-badge.tsx  search-box.tsx  due-list.tsx
    garment-measure-form.tsx  order-form/{order-form,items-step,measure-step,payment-step}.tsx
  app/
    manifest.ts  icon.png  apple-icon.png  layout.tsx  globals.css
    login/page.tsx  login/actions.ts
    (app)/layout.tsx  (app)/page.tsx
    (app)/customers/new/page.tsx  (app)/customers/actions.ts
    (app)/customers/[accountId]/page.tsx
    (app)/customers/[accountId]/people/[personId]/garments/[garmentId]/page.tsx
    (app)/orders/new/page.tsx  (app)/orders/actions.ts
    (app)/orders/[orderId]/page.tsx  (app)/orders/[orderId]/edit/page.tsx
    (app)/orders/[orderId]/slip/page.tsx
    (app)/settings/page.tsx  (app)/settings/actions.ts
    (app)/settings/garments/[garmentId]/page.tsx
    api/search/route.ts  api/cron/backup/route.ts
tests/
  unit/*.test.ts  components/*.test.tsx  db/*.test.ts  db/helpers.ts
  e2e/*.spec.ts  e2e/global-setup.ts
vercel.json  vitest.config.ts  playwright.config.ts  .env.example
```

Shared result type for every server action (`src/lib/action-result.ts`):

```ts
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }
```

---

### Task 1: Project scaffold and measurement notation

**Files:**
- Create: Next.js app at repo root (keep existing `README.md`, `docs/`), `vitest.config.ts`, `.env.example`, `src/lib/measure.ts`
- Test: `tests/unit/measure.test.ts`

**Interfaces:**
- Produces: `type MeasureValue = { v: number; loose: boolean }`; `parseMeasure(input: string): MeasureValue | null`; `formatMeasure(m: MeasureValue): string`; `applyChip(current: string, chip: '¼' | '½' | '¾' | '+'): string`. npm scripts `dev`, `build`, `test`, `test:db`, `test:e2e`, `db:types`.

- [ ] **Step 1: Scaffold.** `create-next-app` refuses a non-empty folder, so run `npx create-next-app@latest .tmp-app --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm`, move its contents into the repo root (do not overwrite `README.md`), delete `.tmp-app`. Set `"strict": true` (default) and `"engines": { "node": ">=24" }`.
- [ ] **Step 2: Install.** Runtime: `@supabase/supabase-js @supabase/ssr zod react-hook-form @hookform/resolvers date-fns lucide-react sonner server-only`. Dev: `vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom pg @types/pg @playwright/test supabase dotenv`. Run `npx shadcn@latest init`, then `npx shadcn@latest add button input label card badge tabs drawer dialog select switch skeleton sonner separator`.
- [ ] **Step 3: Config.** `vitest.config.ts` with two projects: `unit` (`tests/unit/**`, `tests/components/**`, environment `jsdom`, setup imports `@testing-library/jest-dom/vitest`) and `db` (`tests/db/**`, environment `node`, setup loads `.env.test.local` with dotenv, `fileParallelism: false`). Scripts: `"test": "vitest run --project unit"`, `"test:db": "vitest run --project db"`, `"test:e2e": "playwright test"`, `"db:types": "supabase gen types typescript --linked > src/types/database.ts"`. `.env.example` lists: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TEST_DATABASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD`, `E2E_BASE_URL`, `CRON_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `DRIVE_FOLDER_ID`. Confirm `.gitignore` has `.env*` and `!.env.example`, plus `tests/e2e/.auth/`.
- [ ] **Step 4: Write the failing test**

```ts
import { parseMeasure, formatMeasure, applyChip } from '@/lib/measure'

describe('parseMeasure', () => {
  it.each([
    ['39', { v: 39, loose: false }],
    ['39½', { v: 39.5, loose: false }],
    ['39 1/2', { v: 39.5, loose: false }],
    ['39.5', { v: 39.5, loose: false }],
    ['39॥', { v: 39.5, loose: false }],
    ['19½+', { v: 19.5, loose: true }],
    ['14¼', { v: 14.25, loose: false }],
    ['14 3/4', { v: 14.75, loose: false }],
    ['  18 ', { v: 18, loose: false }],
  ])('parses %s', (input, expected) => expect(parseMeasure(input)).toEqual(expected))

  it.each(['', 'abc', '39.3', '0', '-2', '+', '200'])('rejects %s', (input) =>
    expect(parseMeasure(input)).toBeNull())
})

describe('formatMeasure', () => {
  it.each([
    [{ v: 39.5, loose: false }, '39½'],
    [{ v: 19.5, loose: true }, '19½+'],
    [{ v: 18, loose: false }, '18'],
    [{ v: 14.25, loose: false }, '14¼'],
    [{ v: 14.75, loose: true }, '14¾+'],
  ])('formats %o as %s', (m, out) => expect(formatMeasure(m)).toBe(out))
})

describe('applyChip', () => {
  it('adds a fraction', () => expect(applyChip('39', '½')).toBe('39½'))
  it('replaces a fraction', () => expect(applyChip('39½', '¼')).toBe('39¼'))
  it('adds loose', () => expect(applyChip('39½', '+')).toBe('39½+'))
  it('toggles loose off', () => expect(applyChip('39½+', '+')).toBe('39½'))
  it('keeps loose when changing fraction', () => expect(applyChip('39½+', '¾')).toBe('39¾+'))
})
```

- [ ] **Step 5: Run** `npm test -- tests/unit/measure.test.ts`. Expected: FAIL, cannot find `@/lib/measure`.
- [ ] **Step 6: Implement** `src/lib/measure.ts`. Accepted values: `0 < v < 200`, in quarter steps only; `॥` means ½; trailing `+` means loose. Empty string returns `null` (the form treats an empty field as blank, not as an error).
- [ ] **Step 7: Run** `npm test` and `npm run build`. Expected: tests PASS, build succeeds.
- [ ] **Step 8: Commit** `git add -A && git commit -m "feat: scaffold Next.js app and shop measurement notation"`

---

### Task 2: Mobile, money, search-query and date helpers

**Files:**
- Create: `src/lib/mobile.ts`, `src/lib/money.ts`, `src/lib/query.ts`, `src/lib/dates.ts`, `src/lib/action-result.ts`
- Test: `tests/unit/helpers.test.ts`

**Interfaces:**
- Produces: `normalizeMobile(input: string): string | null`; `formatMobile(m: string): string`; `formatRupees(paise: number): string`; `rupeesToPaise(input: string): number | null`; `balanceLabel(totalPaise: number, paidPaise: number): { kind: 'due' | 'paid' | 'refund'; amountPaise: number }`; `classifyQuery(raw: string): { kind: 'digits' | 'text' | 'empty'; value: string }`; `formatDay(isoDate: string): string`; `deliveryTone(deliveryIso: string, todayIso: string): 'overdue' | 'today' | 'soon' | 'later'`; `ActionResult<T>` (see File Structure).

- [ ] **Step 1: Write the failing test**

```ts
import { normalizeMobile, formatMobile } from '@/lib/mobile'
import { formatRupees, rupeesToPaise, balanceLabel } from '@/lib/money'
import { classifyQuery } from '@/lib/query'
import { formatDay, deliveryTone } from '@/lib/dates'

it.each([
  ['9825012345', '9825012345'], ['+91 98250 12345', '9825012345'],
  ['09825012345', '9825012345'], ['919825012345', '9825012345'],
  ['98250-12345', '9825012345'], ['12345', null], ['5825012345', null],
])('normalizeMobile(%s)', (i, o) => expect(normalizeMobile(i)).toBe(o))
it('formatMobile', () => expect(formatMobile('9825012345')).toBe('98250 12345'))

it.each([[125000, '₹1,250'], [125050, '₹1,250.50'], [12500000, '₹1,25,000'], [0, '₹0']])(
  'formatRupees(%i)', (p, s) => expect(formatRupees(p)).toBe(s))
it.each([['1250', 125000], ['1,250.5', 125050], ['abc', null], ['-5', null], ['', null]])(
  'rupeesToPaise(%s)', (s, p) => expect(rupeesToPaise(s)).toBe(p))
it('balanceLabel', () => {
  expect(balanceLabel(100000, 40000)).toEqual({ kind: 'due', amountPaise: 60000 })
  expect(balanceLabel(100000, 100000)).toEqual({ kind: 'paid', amountPaise: 0 })
  expect(balanceLabel(100000, 120000)).toEqual({ kind: 'refund', amountPaise: 20000 })
})

it.each([
  ['98250', { kind: 'digits', value: '98250' }],
  ['+91 98250', { kind: 'digits', value: '98250' }],
  [' 1745 ', { kind: 'digits', value: '1745' }],
  ['Mait', { kind: 'text', value: 'Mait' }],
  ['R2', { kind: 'text', value: 'R2' }],
  ['   ', { kind: 'empty', value: '' }],
])('classifyQuery(%s)', (q, o) => expect(classifyQuery(q)).toEqual(o))

it('formatDay', () => expect(formatDay('2026-12-10')).toBe('Thu, 10 Dec'))
it.each([['2026-12-02', 'overdue'], ['2026-12-03', 'today'], ['2026-12-05', 'soon'], ['2026-12-06', 'later']])(
  'deliveryTone(%s)', (d, t) => expect(deliveryTone(d, '2026-12-03')).toBe(t))
```

- [ ] **Step 2: Run** `npm test -- tests/unit/helpers.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the five files. `normalizeMobile` strips non-digits, drops a leading `91` from 12 digits or `0` from 11, and requires `^[6-9]\d{9}$`. `classifyQuery` treats input as digits when it contains only digits, spaces, `+` and `-`, and drops a leading `+91`. `formatRupees` uses `Intl.NumberFormat('en-IN')` and shows paise only when they are non-zero. `deliveryTone`: `soon` means within 2 days.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat: mobile, money, query and date helpers"`

---

### Task 3: Database schema, security rules and seed data

**Files:**
- Create: `supabase/migrations/20261203000001_schema.sql`, `..._rls.sql`, `..._seed.sql`, `tests/db/helpers.ts`
- Test: `tests/db/schema.test.ts`

**Interfaces:**
- Produces tables exactly as spec 6.1, plus: enums `order_status ('booked','ready','delivered','cancelled')`, `field_type ('number','text','choice')`, `payment_method ('cash','upi','other')`; sequences `customer_no_seq` (start 1) and `slip_no_seq` (start 1745); `orders.client_ref uuid unique not null`; table `payment_audit(id, payment_id, order_id, amount_paise, method, paid_on, deleted_by uuid, deleted_at timestamptz)`; table `backup_runs(id, ran_at timestamptz default now(), ok boolean, file_name text, error text)`; `accounts.mobile` check `~ '^[6-9][0-9]{9}$'`, same for `alt_mobile` when not null; extension `pg_trgm`, GIN trigram index on `people.name`, btree `text_pattern_ops` on `accounts.mobile`.
- Produces `is_shop_member(): boolean` (security definer, `stable`).
- Produces test helper `withUser<T>(opts: { member: boolean }, fn: (q: Q) => Promise<T>): Promise<T>` where `type Q = <R = any>(sql: string, params?: unknown[]) => Promise<R[]>`.

- [ ] **Step 1: Write `tests/db/helpers.ts`.** `withUser` opens a `pg` client on `TEST_DATABASE_URL`, runs `BEGIN`, inserts a row into `auth.users` (random id, email `t-<id>@example.test`, `aud`/`role` = `authenticated`), inserts `shop_members(user_id,'owner')` if `member`, then `set local role authenticated` and `select set_config('request.jwt.claims', json_build_object('sub', $1, 'role', 'authenticated')::text, true)`, calls `fn`, and **always** runs `ROLLBACK`. Note in a comment: sequences (`nextval`, `setval`) are not rolled back, so slip numbers in dev move forward; that is accepted.
- [ ] **Step 2: Write the failing test**

```ts
import { withUser } from './helpers'

it('non-members see nothing and cannot write', async () => {
  await withUser({ member: false }, async (q) => {
    expect(await q('select * from garment_types')).toHaveLength(0)
    await expect(q(`insert into accounts(mobile) values ('9825012345')`)).rejects.toThrow(/row-level security/)
  })
})

it('seeds garments and fields in shop order', async () => {
  await withUser({ member: true }, async (q) => {
    const g = await q<{ name: string }>('select name from garment_types order by sort_order')
    expect(g.map((r) => r.name)).toEqual(['Shirt', 'Pant', 'Blazer', 'Koti', 'Kurta', 'Jodhpuri', 'Indo-western', 'Safari'])
    const fields = async (name: string) => (await q<{ label: string }>(
      `select f.label from measurement_fields f join garment_types g on g.id = f.garment_type_id
       where g.name = $1 order by f.sort_order`, [name])).map((r) => r.label)
    expect(await fields('Pant')).toEqual(['Length', 'Waist', 'Seat', 'Thigh', 'Knee', 'Bottom', 'Rise'])
    expect(await fields('Shirt')).toEqual(['Length', 'Shoulder', 'Sleeve', 'Chest', 'Stomach', 'Seat', 'Collar'])
    expect(await fields('Koti')).toEqual(['Length'])
    const [s] = await q('select * from shop_settings')
    expect(s.next_slip_start).toBe(1745)
    expect(s.print_enabled).toBe(false)
    expect(s.share_enabled).toBe(false)
  })
})

it('enforces mobile format and uniqueness', async () => {
  await withUser({ member: true }, async (q) => {
    await expect(q(`insert into accounts(mobile) values ('12345')`)).rejects.toThrow(/check/)
    await q(`insert into accounts(mobile) values ('9825099999')`)
    await expect(q(`insert into accounts(mobile) values ('9825099999')`)).rejects.toThrow(/duplicate key/)
  })
})
```

- [ ] **Step 3: Run** `npm run test:db`. Expected: FAIL (the tables don't exist yet).
- [ ] **Step 4: Write the three migrations.** `rls.sql`: enable RLS on every table. One policy per table `for all to authenticated using (is_shop_member()) with check (is_shop_member())`. `shop_members`: the user can only select their own row. Grant `usage` on both sequences to `authenticated`. `seed.sql`: one `shop_settings` row (name `Umiya Stitch Studio`, address `1st floor, Metro Complex, near Ramji Mandir, Gundawadi Main Road, Rajkot`, phone `98898 34334`, `next_slip_start` 1745), plus the garments and fields from Global Constraints. All seeded fields are `number`.
- [ ] **Step 5: Apply** `npx supabase link --project-ref <dev-ref>` then `npx supabase db push`. Expected: 3 migrations applied.
- [ ] **Step 6: Run** `npm run test:db`. Expected: PASS.
- [ ] **Step 7: Commit** `git add supabase tests/db && git commit -m "feat(db): schema, RLS and seed data"`

---

### Task 4: Customer functions: create, family, measurements, move

**Files:**
- Create: `supabase/migrations/20261203000004_customers.sql`
- Test: `tests/db/customers.test.ts`

**Interfaces:**
- Produces:
  - `create_customer(p_mobile text, p_name text, p_alt_mobile text default null) returns table(account_id uuid, person_id uuid, customer_no int)`. If the mobile already exists, it raises `mobile_exists`, with the existing account id in `detail`.
  - `add_person(p_account_id uuid, p_name text) returns table(person_id uuid, customer_no int)`
  - `save_measurements(p_person_id uuid, p_garment_type_id uuid, p_values jsonb, p_order_id uuid default null) returns uuid`. It raises `unknown_field` if a key is not a field of that garment.
  - `move_person(p_person_id uuid, p_target_mobile text) returns uuid`. It returns the target account id, and creates that account if it doesn't exist.
  - view `person_current_measurements(person_id, garment_type_id, measurement_set_id, values, taken_at)`: the newest set per (person, garment), `security_invoker = true`.
- Measurement values JSON: number field → `{"v":39.5,"loose":false}`; text → `{"t":"..."}`; choice → `{"c":"..."}`.

- [ ] **Step 1: Write the failing test**

```ts
import { withUser } from './helpers'
const shirtId = `(select id from garment_types where name='Shirt')`
const field = (label: string) => `(select f.id from measurement_fields f join garment_types g on g.id=f.garment_type_id where g.name='Shirt' and f.label='${label}')`

it('creates a customer and family members with their own numbers', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011111','Maitray Upadhyay')`)
    const [b] = await q(`select * from add_person($1,'Rushi Upadhyay')`, [a.account_id])
    expect(b.customer_no).toBeGreaterThan(a.customer_no)
    await expect(q(`select * from create_customer('9825011111','Someone')`)).rejects.toThrow(/mobile_exists/)
  })
})

it('keeps measurement history and returns the latest as current', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011112','Test One')`)
    const [{ id: chest }] = await q(`select ${field('Chest')} as id`)
    await q(`select save_measurements($1, ${shirtId}, jsonb_build_object($2::text, '{"v":33.5,"loose":false}'::jsonb))`, [a.person_id, chest])
    await q(`select save_measurements($1, ${shirtId}, jsonb_build_object($2::text, '{"v":34,"loose":true}'::jsonb))`, [a.person_id, chest])
    const cur = await q(`select values from person_current_measurements where person_id=$1`, [a.person_id])
    expect(cur).toHaveLength(1)
    expect(cur[0].values[chest]).toEqual({ v: 34, loose: true })
    expect(await q(`select 1 from measurement_sets where person_id=$1`, [a.person_id])).toHaveLength(2)
  })
})

it('rejects values for fields of another garment', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011113','Test Two')`)
    await expect(q(`select save_measurements($1, ${shirtId}, '{"00000000-0000-0000-0000-000000000000":{"v":1,"loose":false}}')`, [a.person_id]))
      .rejects.toThrow(/unknown_field/)
  })
})

it('moves a person to a new or existing mobile', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011114','Father')`)
    const [son] = await q(`select * from add_person($1,'Son')`, [a.account_id])
    const [{ move_person: newAcc }] = await q(`select move_person($1,'9825011115')`, [son.person_id])
    expect(newAcc).not.toBe(a.account_id)
    const [{ move_person: back }] = await q(`select move_person($1,'9825011114')`, [son.person_id])
    expect(back).toBe(a.account_id)
  })
})
```

- [ ] **Step 2: Run** `npm run test:db -- tests/db/customers.test.ts`. Expected: FAIL (the functions don't exist).
- [ ] **Step 3: Write the migration.** All functions are `security invoker`, so the RLS rules still apply inside them. Raise errors with `raise exception '<code>' using errcode = 'P0001'`. Apply it with `npx supabase db push`.
- [ ] **Step 4: Run** `npm run test:db`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat(db): customer, family and measurement functions"`

---

### Task 5: Order functions: slip numbers, totals, snapshots, payments

**Files:**
- Create: `supabase/migrations/20261203000005_orders.sql`
- Test: `tests/db/orders.test.ts`

**Interfaces:**
- Consumes: Task 4 functions; `client_ref`, `payment_audit` from Task 3.
- Produces:
  - `create_order(p_client_ref uuid, p_account_id uuid, p_booking_date date, p_delivery_date date, p_adjustment_paise int, p_notes text, p_items jsonb, p_advance_paise int, p_advance_method payment_method) returns table(order_id uuid, slip_no int)`. `p_items` is `[{ "person_id", "garment_type_id" (nullable), "item_name" (needed when garment is null), "qty", "rate_paise", "values" (nullable, the same map as save_measurements), "notes" }]`. When `p_client_ref` already exists, the function returns the existing order and inserts nothing.
  - `update_order(p_order_id uuid, p_booking_date date, p_delivery_date date, p_adjustment_paise int, p_notes text, p_items jsonb) returns void`. Items with an `id` are updated in place (keeping `delivered_at`), items without one are inserted, and ids that are missing are deleted. Raises `order_locked` if the order is delivered or cancelled.
  - `set_order_status(p_order_id uuid, p_status order_status) returns void`. Allowed moves: booked→ready, ready→booked, ready→delivered, booked→delivered, delivered→ready, booked|ready→cancelled. Anything else raises `bad_status_change`.
  - `mark_item_delivered(p_item_id uuid, p_delivered boolean) returns void`. When every item is delivered, it sets the order to `delivered`.
  - `add_payment(p_order_id uuid, p_amount_paise int, p_method payment_method, p_paid_on date, p_note text) returns uuid`. Raises `bad_amount` if the amount is ≤ 0.
  - `delete_payment(p_payment_id uuid) returns void`. It writes a `payment_audit` row (with `deleted_by = auth.uid()`) and then deletes the payment.
  - `set_slip_start(p_next int) returns void`. Raises `slip_start_too_low` if `p_next` ≤ max(orders.slip_no) or lower than the current next value. Otherwise it calls `setval(..., p_next, false)` and updates `shop_settings.next_slip_start`.
  - view `order_totals(order_id, items_paise, adjustment_paise, total_paise, paid_paise, balance_paise)`, `security_invoker = true`.
- Item snapshot (`order_items.measurements`): `{ "garment": "Shirt", "fields": [{ "id", "label", "type", "value" }] }`, built inside the function from the current field labels. It contains only the fields that have values, in `sort_order`.
- Validation errors: `no_items`, `delivery_before_booking`, `bad_qty` (qty < 1), `bad_rate` (< 0), `person_not_in_account`.

- [ ] **Step 1: Write the failing test** (`tests/db/orders.test.ts`; a local helper `newOrder(q, overrides)` creates a customer and calls `create_order` with one Shirt item that has a Chest value)

```ts
it('issues increasing slip numbers from 1745 upward', async () => { /* two orders: b.slip_no === a.slip_no + 1, a.slip_no >= 1745 */ })

it('same client_ref returns the same order (double tap)', async () => {
  // call create_order twice with the same p_client_ref → same order_id and slip_no; count(orders where client_ref) = 1
})

it('computes totals in SQL', async () => {
  // items: Shirt qty 2 × 80000, Pant qty 1 × 120000; adjustment -10000; advance 100000
  // order_totals: items_paise 280000, total_paise 270000, paid_paise 100000, balance_paise 170000
})

it('order snapshot does not change when a field is renamed or re-measured', async () => {
  // create order with Chest 33½; then update measurement_fields set label='Chest (round)' for Chest;
  // then save_measurements with Chest 35 for that person.
  // order_items.measurements.fields[0] → { label: 'Chest', value: { v: 33.5, loose: false } }
})

it('links a measurement set to the order', async () => { /* measurement_sets where order_id = new order → 1 row */ })

it('rejects an item for a person outside the account', async () => { /* → /person_not_in_account/ */ })

it('locks delivered orders and auto-delivers when all pieces are delivered', async () => {
  // two items; mark_item_delivered both → orders.status = 'delivered'; update_order → /order_locked/
})

it('audits deleted payments and allows overpayment', async () => {
  // order total 270000 with no advance: add_payment 0 → /bad_amount/; add 300000 → balance_paise -30000
  // delete_payment → payment_audit has 1 row with amount_paise 300000
})

it('slip start only moves forward', async () => {
  // set_slip_start(1) → /slip_start_too_low/; set_slip_start(max+10) → next order slip_no = max+10
})
```

Each comment lists the exact assertions to write.

- [ ] **Step 2: Run** `npm run test:db -- tests/db/orders.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write the migration.** Everything in `create_order` happens in one function call (one transaction): it inserts the order with `nextval('slip_no_seq')`, then the items with snapshots, then a `measurement_sets` row (with `order_id`) for each item that has values, then the advance payment if it is > 0. Apply it with `npx supabase db push`.
- [ ] **Step 4: Run** `npm run test:db`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat(db): orders, slip numbers, totals, payments"`

---

### Task 6: Read models: search, last order, due list

**Files:**
- Create: `supabase/migrations/20261203000006_read_models.sql`
- Test: `tests/db/read-models.test.ts`

**Interfaces:**
- Produces:
  - `search_customers(p_kind text, p_value text, p_limit int default 8) returns table(person_id uuid, account_id uuid, name text, mobile text, alt_mobile text, customer_no int, last_slip_no int, last_order_date date)`. `p_kind` is `'digits'` (mobile or alt_mobile contains the value, or the value equals a slip number, which returns the people on that slip) or `'text'` (name `ILIKE '%value%'`, with `%`, `_` and `\` escaped). Order: exact or prefix matches first, then the most recent order, then name. Archived people are left out.
  - view `person_orders(person_id, order_id, slip_no, booking_date, delivery_date, status)`: one row per person per order. Last order = `order by booking_date desc, slip_no desc limit 1`.
  - view `due_orders(order_id, slip_no, account_id, mobile, names text[], delivery_date, status, balance_paise)`: status booked or ready, sorted by delivery_date.
  - All views use `security_invoker = true`.

- [ ] **Step 1: Write the failing test**

```ts
it('finds by part of mobile, alt mobile, and slip number', async () => { /* '50111' finds person; alt_mobile digits find; String(slip_no) returns both people on that slip */ })
it('finds by name, case-insensitive', async () => { /* 'mAiT' finds 'Maitray Upadhyay' */ })
it('treats % _ and quotes as plain text', async () => {
  // people 'A_B Test' and 'AXB Test': search text 'A_B' → only 'A_B Test'
  // search '%' → 0 rows; search "O'Brien" → resolves without error
})
it('returns last slip and date per person', async () => { /* after two orders, last_slip_no = newer slip */ })
it('limits results to 8', async () => { /* 10 people named 'Same Name' → 8 rows */ })
it('due_orders lists open orders by delivery date with balance', async () => { /* delivered order absent; order with earlier date first */ })
```

- [ ] **Step 2: Run** `npm run test:db -- tests/db/read-models.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write the migration** and apply it with `npx supabase db push`.
- [ ] **Step 4: Run** `npm run test:db`. Expected: PASS.
- [ ] **Step 5: Generate types** with `npm run db:types`. Expected: `src/types/database.ts` contains `search_customers` and `create_order`.
- [ ] **Step 6: Commit** `git commit -am "feat(db): search, last order and due list"`

---

### Task 7: Login and the auth guard

**Files:**
- Create: `src/server/supabase.ts`, `src/server/admin.ts`, `src/proxy.ts`, `src/app/login/page.tsx`, `src/app/login/actions.ts`, `playwright.config.ts`, `tests/e2e/global-setup.ts`
- Test: `tests/e2e/auth.spec.ts`

**Interfaces:**
- Produces: `createClient(): Promise<SupabaseClient<Database>>` (cookie-based, for server components and actions); `createAdminClient(): SupabaseClient<Database>` (service role, `import "server-only"`); `signIn(prev: ActionResult<null> | null, form: FormData): Promise<ActionResult<null>>`; `signOut(): Promise<void>`. Playwright storage state at `tests/e2e/.auth/owner.json`.

- [ ] **Step 1: Write `playwright.config.ts`.** One project using the `devices['Pixel 7']` preset. `baseURL` is `process.env.E2E_BASE_URL ?? 'http://localhost:3000'`. When there's no `E2E_BASE_URL`, `webServer` runs `npm run dev`. `globalSetup` logs in with `E2E_EMAIL`/`E2E_PASSWORD` and saves the storage state. Specs use that state unless they opt out.
- [ ] **Step 2: Write the failing test**

```ts
test.describe('logged out', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  test('redirects to login', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login/)
  })
  test('wrong password shows a clear error', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(process.env.E2E_EMAIL!)
    await page.getByLabel('Password').fill('wrong-password')
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByText('Wrong email or password')).toBeVisible()
  })
})
test('logged in owner lands on home with search', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByPlaceholder('Search mobile, name or slip no.')).toBeVisible()
})
```

- [ ] **Step 3: Run** `npm run test:e2e -- auth`. Expected: FAIL.
- [ ] **Step 4: Implement.** `proxy.ts` refreshes the Supabase session cookie and sends unauthenticated requests to `/login`. It skips `/login`, `/api/cron/*`, `/manifest.webmanifest`, icons and static files. The login page is one card with large inputs and a full-width "Log in" button, and it shows a pending state while signing in. Add a temporary `(app)/page.tsx` that has only the search placeholder input; Task 9 replaces it.
- [ ] **Step 5: Run** `npm run test:e2e -- auth`. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -am "feat: Supabase login and auth guard"`

---

### Task 8: App shell, home-screen install and mobile UI kit

**Files:**
- Create: `src/app/(app)/layout.tsx`, `src/app/manifest.ts`, `src/app/icon.png`, `src/app/apple-icon.png`, `src/components/{bottom-nav,submit-button,confirm-sheet,measure-input,money-input,balance-badge}.tsx`
- Test: `tests/components/ui-kit.test.tsx`

**Interfaces:**
- Consumes: `parseMeasure`, `formatMeasure`, `applyChip` (Task 1); `rupeesToPaise`, `formatRupees`, `balanceLabel` (Task 2).
- Produces:
  - `<SubmitButton pending: boolean onPress?: () => void>`: disabled and showing a spinner while pending, and taps during pending are ignored.
  - `<ConfirmSheet open title message confirmLabel destructive? onConfirm onOpenChange>`: a shadcn Drawer.
  - `<MeasureInput label value: string onChange(next: string) error?>`: a large input with `inputMode="decimal"`. Chips `¼ ½ ¾ +` appear under it while it is focused and use `applyChip`. On blur, if `parseMeasure(value)` is null and the value isn't empty, it shows "Use a whole number with ¼, ½ or ¾".
  - `<MoneyInput label valuePaise: number | null onChange(paise: number | null)>`
  - `<BalanceBadge totalPaise paidPaise>` shows "₹600 due" (amber), "Paid" (green) or "Refund due ₹200" (red).
  - `<BottomNav>` has 3 items: Home `/`, New order `/orders/new` (raised centre button), Settings `/settings`.
- Manifest: name `Umiya Stitch Studio`, short_name `Umiya`, `display: 'standalone'`, `start_url: '/'`, `theme_color: '#C62828'`, `background_color: '#ffffff'`, icons 192 and 512 (a white "U" on Umiya red).

- [ ] **Step 1: Write the failing test**

```tsx
it('MeasureInput applies chips and validates', async () => {
  const user = userEvent.setup(); const onChange = vi.fn()
  const { rerender } = render(<MeasureInput label="Chest" value="39" onChange={onChange} />)
  await user.click(screen.getByLabelText('Chest'))
  await user.click(screen.getByRole('button', { name: '½' }))
  expect(onChange).toHaveBeenLastCalledWith('39½')
  rerender(<MeasureInput label="Chest" value="39.3" onChange={onChange} />)
  await user.tab()
  expect(screen.getByText('Use a whole number with ¼, ½ or ¾')).toBeInTheDocument()
  expect(screen.getByLabelText('Chest')).toHaveAttribute('inputmode', 'decimal')
})
it('MoneyInput reports paise', async () => { /* type '1250' → onChange(125000) */ })
it('SubmitButton ignores taps while pending', async () => { /* pending → button disabled; click → onPress not called */ })
it('BalanceBadge texts', () => { /* (100000,40000) '₹600 due'; (100000,100000) 'Paid'; (100000,120000) 'Refund due ₹200' */ })
```

- [ ] **Step 2: Run** `npm test -- tests/components/ui-kit.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the components, the `(app)` layout (a top bar with the shop name, the content area, `<BottomNav>`, and `<Toaster position="top-center">`), and the manifest and icons. In `globals.css`, inputs use `font-size: 16px` and sticky bottom bars use `env(safe-area-inset-bottom)`.
- [ ] **Step 4: Run** `npm test` and `npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat: app shell, PWA manifest and mobile UI kit"`

---

### Task 9: Home, live search and new customer

**Files:**
- Create: `src/app/api/search/route.ts`, `src/components/search-box.tsx`, `src/components/due-list.tsx`, `src/app/(app)/page.tsx`, `src/app/(app)/customers/new/page.tsx`, `src/app/(app)/customers/actions.ts`, `src/server/customers.ts`
- Test: `tests/components/search-box.test.tsx`, `tests/e2e/customer.spec.ts`

**Interfaces:**
- Consumes: `search_customers`, `due_orders`, `create_customer` (Tasks 4 and 6); `classifyQuery`, `normalizeMobile`, `formatMobile`, `deliveryTone`, `formatDay` (Task 2).
- Produces:
  - `GET /api/search?q=` returns `{ results: SearchRow[] }`, where `SearchRow` is the row type of `search_customers`. Returns 401 when signed out, and `{ results: [] }` when the query is empty.
  - `createCustomerAction(prev, form: FormData): Promise<ActionResult<{ accountId: string; personId: string }>>`. When the mobile already exists, it returns `{ ok: false, error: 'mobile_exists', fieldErrors: { mobile: 'This number already belongs to <name>.' } }`, and the page shows an "Open" link to that account.
  - `<SearchBox>`: debounce 200 ms; aborts the previous request; shows up to 8 rows of `name`, `98250 12345 · #<customer_no>` and `Last: #<slip> · <date>`. A row opens `/customers/<accountId>?person=<personId>`. If the query is 10 digits with no result, it shows the row "Add new customer with 98250 12345", linking to `/customers/new?mobile=…`. A text query with no result shows "No customer named '<q>'. Add new".

- [ ] **Step 1: Write the failing component test** (mock `fetch`)

```tsx
it('debounces and shows rows', async () => { /* type 'mai' quickly → fetch called once with '/api/search?q=mai'; row 'Maitray Upadhyay' visible */ })
it('cancels the previous request when typing on', async () => { /* first request's AbortSignal.aborted === true */ })
it('offers to add a new customer for an unknown 10-digit mobile', async () => {
  /* results [] for '9825012345' → link 'Add new customer with 98250 12345' href '/customers/new?mobile=9825012345' */
})
```

- [ ] **Step 2: Write the failing e2e** (`tests/e2e/customer.spec.ts`; use a random mobile `98${random 8 digits}`)

```ts
test('add a customer from search, then find them by 4 digits and by name', async ({ page }) => {
  // home → type '+91 ' + mobile → click 'Add new customer with …' → name 'E2E Maitray' → Save
  // → customer page shows 'E2E Maitray' and formatted mobile
  // home → type last 4 digits → row 'E2E Maitray' visible; type 'e2e mait' → row visible
})
```

- [ ] **Step 3: Run** `npm test -- search-box` and `npm run test:e2e -- customer`. Expected: FAIL.
- [ ] **Step 4: Implement.** On Home, `<SearchBox autoFocus>` is at the top. Below it, `<DueList>` has the heading "Due for delivery", one row per due order (slip no., names, date coloured by `deliveryTone`, balance) linking to the order page, and the empty state "Nothing due. All caught up." On the new-customer page, mobile is prefilled from `?mobile`, with fields for name and optional second mobile, and a sticky "Save customer" button.
- [ ] **Step 5: Run** both tests. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -am "feat: home, live customer search, add customer"`

---

### Task 10: Customer page, family members and measurements

**Files:**
- Create: `src/app/(app)/customers/[accountId]/page.tsx`, `src/app/(app)/customers/[accountId]/people/[personId]/garments/[garmentId]/page.tsx`, `src/components/garment-measure-form.tsx`
- Modify: `src/app/(app)/customers/actions.ts`, `src/server/customers.ts`
- Test: `tests/components/garment-measure-form.test.tsx`, `tests/e2e/measurements.spec.ts`

**Interfaces:**
- Consumes: `add_person`, `save_measurements`, `move_person`, `person_current_measurements`, `person_orders`, `order_totals` (Tasks 4–6); `MeasureInput`, `BalanceBadge`, `ConfirmSheet`, `SubmitButton` (Task 8).
- Produces:
  - `<GarmentMeasureForm fields: FieldDef[] initial: Record<string, unknown> onSubmit(values: Record<string, unknown>)>`. `FieldDef = { id: string; label: string; type: 'number' | 'text' | 'choice'; choices: string[] | null }`. It renders fields in the order given. Number fields use `MeasureInput`, text uses `Input`, and choice uses large chips. The keyboard "Next" key moves to the next field. On submit, it returns only filled fields, in the stored JSON shapes from Task 4.
  - Actions: `addPersonAction(accountId, name)`, `saveMeasurementsAction(personId, garmentId, values)`, `movePersonAction(personId, mobile)`, `archivePersonAction(personId)`, all returning `ActionResult`.
- The customer page shows:
  - the header: mobile as a `tel:` link and the alt mobile;
  - a row of family chips you can scroll sideways (selected person via `?person=`), plus "+ Add member", which opens a sheet;
  - for the selected person, a **Last order** card (slip no., dates, items, `BalanceBadge`, tap to open);
  - a **Measurements** list with one row per garment: garment name, "Updated 12 Nov" and the values inline as `Chest 33½ · Seat 33½ …`, or "Not measured yet". Tapping a row opens the edit page;
  - **All orders**;
  - a sticky button "New order for <name>" that links to `/orders/new?account=…&person=…`;
  - a "⋯" menu with "Move to another mobile" and "Archive".
- The edit page shows the form prefilled from the current measurements, a sticky "Save measurements" button, and below it a **History** list of earlier sets (date and values).

- [ ] **Step 1: Write the failing component test**

```tsx
it('renders fields in order, with chips for choice fields', () => { /* labels in given order; choice 'Collar type' renders buttons 'Chinese','Regular' */ })
it('returns only filled fields in stored shape', async () => {
  // Chest '33½' + Collar type 'Chinese', Seat blank → onSubmit({ [chestId]: { v: 33.5, loose: false }, [collarTypeId]: { c: 'Chinese' } })
})
it('blocks submit when a number field is invalid', async () => { /* '33.3' → onSubmit not called, error shown */ })
```

- [ ] **Step 2: Write the failing e2e**

```ts
test('add a family member and save shirt measurements', async ({ page }) => {
  // create customer (helper) → '+ Add member' 'E2E Son' → select Son → tap 'Shirt'
  // fill Chest '33', chip '½', Shoulder '18' → Save → back on customer page row shows 'Chest 33½' and 'Shoulder 18'
  // father's Shirt row still says 'Not measured yet'
})
```

- [ ] **Step 3: Run** both tests. Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** both tests. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -am "feat: customer page, family members, measurements"`

---

### Task 11: New and edit order flow

**Files:**
- Create: `src/lib/order-schema.ts`, `src/lib/order-draft.ts`, `src/components/order-form/{order-form,items-step,measure-step,payment-step}.tsx`, `src/app/(app)/orders/new/page.tsx`, `src/app/(app)/orders/[orderId]/edit/page.tsx`, `src/app/(app)/orders/actions.ts`, `src/server/orders.ts`
- Test: `tests/unit/order-schema.test.ts`, `tests/components/order-form.test.tsx`, `tests/e2e/order.spec.ts`

**Interfaces:**
- Consumes: `create_order`, `update_order`, `person_current_measurements` (Tasks 4 and 5); `GarmentMeasureForm` (Task 10); `MoneyInput`, `SubmitButton` (Task 8).
- Produces:
  - `orderInputSchema` (Zod) and `type OrderInput = { clientRef: string; accountId: string; bookingDate: string; deliveryDate: string; adjustmentPaise: number; notes: string; items: OrderItemInput[]; advancePaise: number; advanceMethod: 'cash' | 'upi' | 'other' }`
  - `OrderItemInput = { id?: string; personId: string; garmentTypeId: string | null; itemName: string | null; qty: number; ratePaise: number; values: Record<string, unknown> | null; notes: string }`
  - `computeTotals(items: Pick<OrderItemInput,'qty'|'ratePaise'>[], adjustmentPaise: number, paidPaise: number): { itemsPaise: number; totalPaise: number; balancePaise: number }`, exported from `order-schema.ts` for the live total (the SQL value is the truth after saving).
  - `saveDraft(accountId: string, draft: OrderInput): void`; `loadDraft(accountId: string): OrderInput | null`; `clearDraft(accountId: string): void`, using localStorage key `umiya:order-draft:<accountId>:v1`.
  - `createOrderAction(input: OrderInput): Promise<ActionResult<{ orderId: string; slipNo: number }>>`; `updateOrderAction(orderId: string, input: Omit<OrderInput,'clientRef'|'advancePaise'|'advanceMethod'>): Promise<ActionResult<null>>`. DB error codes are turned into the schema messages below.
- Flow: three steps on one page. A step header shows `1 Items · 2 Measurements · 3 Dates & payment`. The sticky bottom bar shows the running total, a "Back" button and "Next", which becomes "Save order" on step 3.
  - **Items:**
    - a person chip, which defaults to `?person`, with other family members selectable;
    - a garment grid (8 large tiles plus "Other");
    - for each added item, a qty stepper (− 1 +), the rate as a `MoneyInput` and a remove button.
  - **Measurements:** one collapsible card per item that has a garment, prefilled from that person's current measurements. The header shows "Same as last time ✓" until a value is edited. Items of the same person and garment share one card.
  - **Dates & payment:**
    - booking date (today) and delivery date, with quick chips `+3 days`, `+7 days`, `+10 days` plus a date picker;
    - adjustment (discount or extra, with a ± toggle);
    - advance paid, with method chips Cash / UPI / Other;
    - notes;
    - a summary of items, total, advance and remaining.
- `clientRef` is `crypto.randomUUID()` and is made once per draft. The draft autosaves on every change (debounced 500 ms), is restored when the page opens with the message "Continuing your unsaved order", and is cleared after a successful save. Saving goes to `/orders/<orderId>` with the toast "Slip #<slipNo> saved".

- [ ] **Step 1: Write the failing unit test**

```ts
it('computes totals', () => {
  expect(computeTotals([{ qty: 2, ratePaise: 80000 }, { qty: 1, ratePaise: 120000 }], -10000, 100000))
    .toEqual({ itemsPaise: 280000, totalPaise: 270000, balancePaise: 170000 })
})
it.each([
  [{ items: [] }, 'Add at least one garment'],
  [{ deliveryDate: '2026-12-01', bookingDate: '2026-12-03' }, "Delivery date can't be before booking date"],
  [{ items: [{ ...item, qty: 0 }] }, 'Quantity must be at least 1'],
  [{ items: [{ ...item, garmentTypeId: null, itemName: '' }] }, 'Name the item, e.g. Alteration'],
])('schema rejects %o', (patch, message) => { /* safeParse({ ...validInput, ...patch }) → issues contain message */ })
// validInput / item: one Shirt item, qty 1, rate 80000, booking '2026-12-03', delivery '2026-12-10', defined at the top of the file
it('draft round-trips and clears', () => { /* saveDraft → loadDraft equal → clearDraft → null */ })
```

- [ ] **Step 2: Write the failing component test**

```tsx
it('keeps everything typed when save fails', async () => {
  // action mock resolves { ok:false, error:'network' } → toast 'Not saved. Check internet and try again.'
  // item rows, rate and delivery date still present; draft still in localStorage
})
it('saves once on double tap', async () => { /* two quick clicks on 'Save order' → action called once */ })
it('restores a draft after reload', async () => { /* seed localStorage → render → 'Continuing your unsaved order' + item visible */ })
```

- [ ] **Step 3: Write the failing e2e**

```ts
test('book an order for a returning customer', async ({ page }) => {
  // seed: customer with Shirt Chest 33½ (helpers) → search by 4 digits → open → 'New order for …'
  // add Shirt, qty to 2, rate 800; add Pant rate 1200 → Next → Shirt card says 'Same as last time ✓' → Next
  // chip '+7 days', advance 1000 Cash → Save order
  // order page: heading 'Slip #' + number ≥ 1745, text '₹1,800 due'
})
```

- [ ] **Step 4: Run** the three tests. Expected: FAIL.
- [ ] **Step 5: Implement.** The edit page reuses `<OrderForm mode="edit">` without the advance field, and shows "This order is delivered and can't be edited" when it is locked.
- [ ] **Step 6: Run** the three tests. Expected: PASS.
- [ ] **Step 7: Commit** `git commit -am "feat: new and edit order flow with draft autosave"`

---

### Task 12: Order page: status, pieces, payments

**Files:**
- Create: `src/app/(app)/orders/[orderId]/page.tsx`
- Modify: `src/app/(app)/orders/actions.ts`, `src/server/orders.ts`
- Test: `tests/e2e/order-payments.spec.ts`

**Interfaces:**
- Consumes: `set_order_status`, `mark_item_delivered`, `add_payment`, `delete_payment`, `order_totals` (Task 5); `BalanceBadge`, `ConfirmSheet`, `MoneyInput` (Task 8).
- Produces actions: `setStatusAction(orderId, status)`, `markItemDeliveredAction(itemId, delivered: boolean)`, `addPaymentAction(orderId, { amountPaise, method, paidOn, note })`, `deletePaymentAction(paymentId)`, all returning `ActionResult<null>`.
- The page shows:
  - the header `Slip #1745`, the customer name(s) linking to the customer page, booking and delivery dates, and a big `BalanceBadge`;
  - a status stepper (Booked → Ready → Delivered) as three large segments; tapping the next one moves the order on, and "Cancel order" sits in the "⋯" menu behind a ConfirmSheet;
  - items: one card each with person, garment, qty × rate, a "Delivered" toggle, and the measurement snapshot (expandable, values formatted);
  - payments: a list of date, method and amount, with delete (ConfirmSheet: "Delete ₹1,000 payment?");
  - a sticky bottom bar with "+ Add payment" (a bottom sheet, with the amount prefilled to the remaining balance) and "Edit", hidden when locked.

- [ ] **Step 1: Write the failing e2e**

```ts
test('part payments, refund, delete and delivery lock', async ({ page }) => {
  // seed order total ₹2,800 advance ₹1,000 → page shows '₹1,800 due'
  // + Add payment (prefilled 1800) change to 500 UPI → '₹1,300 due'
  // + Add payment 2000 → 'Refund due ₹700'
  // delete the 2000 payment via sheet → '₹1,300 due'
  // mark both items Delivered → status shows Delivered, 'Edit' not visible
})
```

- [ ] **Step 2: Run** `npm run test:e2e -- order-payments`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat: order page with status, delivery and payments"`

---

### Task 13: Settings: shop, slip start, garments and fields

**Files:**
- Create: `supabase/migrations/20261203000007_settings.sql`, `src/lib/backup-status.ts`, `src/app/(app)/settings/page.tsx`, `src/app/(app)/settings/garments/[garmentId]/page.tsx`, `src/app/(app)/settings/actions.ts`, `src/server/settings.ts`
- Test: `tests/db/settings.test.ts`, `tests/unit/backup-status.test.ts`, `tests/e2e/settings.spec.ts`

**Interfaces:**
- Consumes: `set_slip_start` (Task 5); `backup_runs` (Task 3).
- Produces:
  - `reorder_garments(p_ids uuid[]) returns void` and `reorder_fields(p_garment_type_id uuid, p_ids uuid[]) returns void`, both setting `sort_order` to the array position.
  - `backupStatus(last: { ran_at: string; ok: boolean } | null, now: Date): 'ok' | 'stale' | 'failed' | 'never'`. `stale` means older than 8 days.
  - Actions: `saveShopAction`, `setSlipStartAction(next: number)` (maps `slip_start_too_low` to "Must be higher than the last slip #<n>"), `addGarmentAction`, `renameGarmentAction`, `archiveGarmentAction`, `restoreGarmentAction`, `reorderGarmentsAction(ids)`, `addFieldAction(garmentId, { label, type, choices })`, `updateFieldAction`, `archiveFieldAction`, `reorderFieldsAction`, and `setToggleAction('print_enabled' | 'share_enabled', on)`, all returning `ActionResult`.
- Settings sections:
  - **Shop** (name, address, phone);
  - **Slip numbers**, showing "Next slip: #1745" and a change field;
  - **Garments**, a list with ↑ ↓ buttons (no drag), tap to edit, "+ Add garment", and archived items under a "Show archived" toggle;
  - **Slip print & share**, two switches;
  - **Backup**, showing "Last backup: Mon, 7 Dec" in green, or red text for stale, failed or never;
  - **Log out**.
- Garment page: rename, then the fields list (↑ ↓, tap to edit label, type and choices), "+ Add field" (type picker Number / Text / Choice; for Choice, an options editor as chips with add and remove), and Archive.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/unit/backup-status.test.ts
it.each([
  [null, 'never'],
  [{ ran_at: '2026-12-01T00:00:00Z', ok: true }, 'ok'],
  [{ ran_at: '2026-11-20T00:00:00Z', ok: true }, 'stale'],
  [{ ran_at: '2026-12-02T00:00:00Z', ok: false }, 'failed'],
])('backupStatus %o', (last, s) => expect(backupStatus(last, new Date('2026-12-03T00:00:00Z'))).toBe(s))
```

```ts
// tests/db/settings.test.ts
it('reorders garments by array position', async () => { /* reverse ids → names come back reversed */ })
```

```ts
// tests/e2e/settings.spec.ts
test('add a field and see it when measuring', async ({ page }) => {
  // Settings → Koti → + Add field 'Chest' Number → back; customer → Koti → field 'Chest' visible
})
test('slip start cannot go backwards', async ({ page }) => { /* set 1 → 'Must be higher than the last slip' */ })
```

- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** and apply the migration with `npx supabase db push`.
- [ ] **Step 4: Run** `npm test`, `npm run test:db` and `npm run test:e2e -- settings`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat: settings for shop, slip start, garments and fields"`

---

### Task 14: Optional print and share slip

**Files:**
- Create: `src/app/(app)/orders/[orderId]/slip/page.tsx`, `src/lib/share-slip.ts`
- Modify: `src/app/(app)/orders/[orderId]/page.tsx` (buttons)
- Test: `tests/unit/share-slip.test.ts`, `tests/e2e/slip.spec.ts`

**Interfaces:**
- Consumes: `shop_settings.print_enabled` / `share_enabled`, `order_totals`.
- Produces: `shareSlip(node: HTMLElement, slipNo: number, deps?: { toBlob?: (n: HTMLElement) => Promise<Blob>; nav?: Navigator }): Promise<'shared' | 'downloaded'>`, using `html-to-image`'s `toBlob` and the file name `slip-<slipNo>.png`.
- Slip page: the shop header (name, address, phone), `Slip #`, names, mobile, booking and delivery dates, an items table (qty × rate = amount), total, paid and remaining. A checkbox "Include measurements" (off by default) adds the snapshot values. Print CSS is `@page { size: A5; margin: 8mm }`, and on-screen controls are hidden when printing. Buttons: "Print" (`window.print()`) and "Share" (`shareSlip`).
- The order page shows a "Print / Share" button only when at least one toggle is on. The slip page only shows the controls that are enabled.

- [ ] **Step 1: Write the failing tests**

```ts
it('uses the share sheet when files can be shared', async () => { /* nav.canShare→true; nav.share called with files[0].name 'slip-1745.png'; returns 'shared' */ })
it('downloads when sharing files is not supported', async () => { /* canShare undefined → anchor download 'slip-1745.png'; returns 'downloaded' */ })
```

```ts
test('slip buttons follow settings', async ({ page }) => {
  // both toggles off → order page has no 'Print / Share'
  // turn print on → slip page shows 'Slip #<n>' and a 'Print' button, no 'Share'
})
```

- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat: optional A5 print and share slip"`

---

### Task 15: Weekly backup to Google Drive

**Files:**
- Create: `src/server/backup/export.ts`, `src/server/backup/drive.ts`, `src/server/backup/prune.ts`, `src/app/api/cron/backup/route.ts`, `vercel.json`
- Test: `tests/unit/prune.test.ts`, `tests/unit/backup-route.test.ts`, `tests/db/export.test.ts`

**Interfaces:**
- Consumes: `createAdminClient` (Task 7); `backup_runs` (Task 3).
- Produces:
  - `BACKUP_TABLES = ['shop_settings','accounts','people','garment_types','measurement_fields','measurement_sets','orders','order_items','payments','payment_audit','shop_members'] as const`
  - `exportAll(db: SupabaseClient): Promise<{ json: string; xlsx: Buffer; counts: Record<string, number> }>`: pages through each table 1000 rows at a time; the xlsx has one sheet per table (`exceljs`).
  - `uploadToDrive(files: { name: string; mimeType: string; body: Buffer | string }[]): Promise<void>` and `listBackupNames(): Promise<{ id: string; name: string }[]>`, plus `deleteFile(id: string): Promise<void>`. These use `googleapis` with an OAuth2 refresh token (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`) and the folder `DRIVE_FOLDER_ID`.
  - `pickFilesToDelete(names: string[], keepDates: number): string[]`: file names `umiya-backup-YYYY-MM-DD.json|.xlsx`. It keeps the newest `keepDates` dates (12) and returns the rest.
  - `GET /api/cron/backup`: returns 401 unless `authorization === 'Bearer ' + CRON_SECRET`. Otherwise it exports, uploads both files, prunes, and inserts a `backup_runs` row (ok, file_name or error). It answers `{ ok, counts }`.
- `vercel.json`: `{ "crons": [{ "path": "/api/cron/backup", "schedule": "30 20 * * 0" }] }` (Sunday 20:30 UTC = Monday 02:00 IST).

- [ ] **Step 1: Write the failing tests**

```ts
it('keeps the newest 12 backup dates', () => {
  const names = Array.from({ length: 14 }, (_, i) => `2026-0${1 + Math.floor(i / 9)}-${String((i % 9) + 10)}`)
    .flatMap((d) => [`umiya-backup-${d}.json`, `umiya-backup-${d}.xlsx`])
  const del = pickFilesToDelete(names, 12)
  expect(del).toHaveLength(4)
  expect(del.every((n) => n.includes('2026-01-10') || n.includes('2026-01-11'))).toBe(true)
})
it('ignores files that are not backups', () => { /* 'notes.txt' never returned */ })
```

```ts
it('cron route rejects calls without the secret', async () => { /* GET without header → 401; deps not called */ })
it('records a failed run', async () => { /* uploadToDrive throws → backup_runs insert ok:false with error message; response 500 */ })
```

```ts
// tests/db/export.test.ts — runs as postgres via TEST_DATABASE_URL
it('exports every backup table', async () => { /* counts has a key for each BACKUP_TABLES entry; garment_types >= 8 */ })
```

- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** The route takes its dependencies (export, upload, list, delete, record) as one injectable object so the unit test can stub them.
- [ ] **Step 4: Run** `npm test` and `npm run test:db`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "feat: weekly backup to Google Drive"`

---

### Task 16: Production deploy and phone check

**Files:**
- Create: `tests/e2e/smoke-prod.spec.ts`, `docs/DEPLOY.md`
- Test: `tests/e2e/smoke-prod.spec.ts`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write `tests/e2e/smoke-prod.spec.ts`.** Read-only: log in, check the search box is visible, open Settings and check that "Next slip: #" and "Last backup" are visible. It never creates data. Skip it unless `E2E_BASE_URL` starts with `https://`.
- [ ] **Step 2: Prod database.** Run `npx supabase link --project-ref <prod-ref>` then `npx supabase db push`. Expected: 7 migrations applied. In the prod dashboard, create the owner user and insert their `shop_members` row.
- [ ] **Step 3: Vercel.** Import `Infinitix-IT-Solutions/Umiya-Stitch-Studio` into the Infinitix Vercel team. Set the env vars from `.env.example` (prod values; no `TEST_*` or `E2E_*`) and generate `CRON_SECRET` with `openssl rand -hex 32`. Deploy. Expected: the build succeeds, and Vercel → Settings → Cron Jobs lists `/api/cron/backup`.
- [ ] **Step 4: Trigger the backup once.** Run `curl -H "Authorization: Bearer $CRON_SECRET" https://<prod-url>/api/cron/backup`. Expected: `{"ok":true,...}`, two files in the Drive folder, and Settings showing today's date in green.
- [ ] **Step 5: Run** `E2E_BASE_URL=https://<prod-url> npm run test:e2e -- smoke-prod`. Expected: PASS.
- [ ] **Step 6: Phone check** (by hand, on one Android phone with Chrome and one iPhone with Safari). "Add to Home Screen" shows the red "U" icon and the name "Umiya", and the app opens with no browser bar. Then: search by 4 digits, add a customer, book an order, add a payment. Write the results in `docs/DEPLOY.md`, together with the deploy steps above.
- [ ] **Step 7: Commit** `git add -A && git commit -m "chore: production deploy notes and smoke test"`, then `git push`.
