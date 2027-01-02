# Simple Order Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A setting switches the order form from today's three steps to two pages: one sheet with every measurement, then quantity and payment.

**Architecture:** Both flows share one `OrderForm`, one draft and one save path; the flow only decides which steps show. A Simple order also sends its whole measurement sheet, which the database checks, freezes in `orders.measurement_sheet` and copies to the customer's current measurements. A null sheet marks a Detailed order.

**Tech Stack:** Next.js 16.5 (App Router), React 19, TypeScript strict, Zod, Tailwind, Postgres on Neon (plain SQL migrations, `pg`), Vitest with Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2027-01-02-simple-order-flow-design.md`

## Global Constraints

- Order flow values are exactly `'detailed'` and `'simple'`; the default is `'detailed'`.
- With the setting on Detailed, every screen, print and saved row stays as it is now. Existing Detailed tests pass with their assertions unchanged.
- `orders.measurement_sheet` null = Detailed order; anything else, `[]` included, = Simple order. In TypeScript test it by truthiness (`order.sheet`), which is true for `[]`.
- Quantities start at 0 in the Simple flow.
- UI copy is plain English. Setting hint, verbatim: "Simple: all measurements on one page, then quantity and payment. Saved orders stay as they are."
- Step names, verbatim: "Measurements" and "Quantity & payment".
- Phone first (360–430 px), tap targets at least 44 px (`size-11`, `h-11`), inputs at least 16 px text.
- A failed save keeps everything typed and shows a toast.
- No new dependencies.
- Before changing a page or server action, read the matching guide in `node_modules/next/dist/docs/` (rule in `AGENTS.md`).
- **Never run a migration against `.env.local` in Tasks 1–9.** It points at the shop's live database. Tests use `.env.test.local`.
- `src/server/db.ts` caches each database function's argument types for the life of the process. Restart any running dev server after Task 1's migration, or `p_sheet` is sent in the wrong format.

## Review Focus

1. **A quantity typed on the keypad from 0 (12 uniforms)** must give 12 and keep the focus, not stop at 1. Test in Task 6.
2. **Opening an old order and adding a garment after the customer was re-measured** must not replace the newer measurements with the old sheet's. Test in Task 1.
3. **A field or garment archived in Settings after booking** must keep its value on the order's sheet when the order is edited. Test in Task 3.
4. **A family member who was only measured, and later moved to another mobile number,** must not block editing the order. Test in Task 3.
5. **Going back from page 2 to fix a measurement** must keep the quantities, rates and notes. Test in Task 7.

## File Structure

| File | Responsibility |
|---|---|
| Create `db/migrations/20270102000014_simple_order_flow.sql` | Columns, sheet helpers, new `create_order` and `update_order` |
| Create `src/lib/measurement-sheet.ts` | Full blocks or single boxes, reading a saved sheet, what it shows |
| Create `src/app/(app)/settings/choice-row.tsx` | The segmented choice, moved out of the slip paper picker |
| Create `src/app/(app)/settings/order-flow-picker.tsx` | The Order flow setting |
| Create `src/components/order-form/sheet-step.tsx` | Page 1 |
| Create `src/components/order-form/item-fields.tsx` | Quantity, rate, note and name inputs of one line, shared by both flows |
| Create `src/components/order-form/quantity-list.tsx` | The quantity part of page 2 |
| Create `src/app/(app)/orders/[orderId]/sheet-section.tsx` | The sheet on the order page |
| Modify `src/lib/order-schema.ts`, `src/lib/order-draft.ts` | Flow, sheet input, drafts |
| Modify `src/server/settings.ts`, `src/server/orders.ts`, both `actions.ts` | Load and save |
| Modify `src/components/measure-input.tsx`, `garment-measure-form.tsx`, `order-form/*` | Compact rows, wiring |
| Modify `src/app/(app)/orders/new/page.tsx`, `[orderId]/edit/page.tsx`, `[orderId]/page.tsx`, `slip/*` | Pages and prints |

Start on a branch: `git switch -c simple-order-flow`, then commit the spec and this plan:

```bash
git add docs/superpowers && git commit -m "Simple order flow: spec and plan"
```

End every commit message in this plan with the line `Co-Authored-By: Claude Code <noreply@anthropic.com>`.

---

### Task 1: Database: the setting, the sheet and the save functions

**Files:**
- Create: `db/migrations/20270102000014_simple_order_flow.sql`
- Test: `tests/db/order-sheet.test.ts` (new), `tests/db/settings.test.ts`

**Interfaces:**
- Consumes: `private.clean_values`, `private.check_measurement_values`, `private.item_snapshot`, `private.snapshot_values`, `private.save_order_measurements` (migration 5).
- Produces:
  - `shop_settings.order_flow text`, `orders.measurement_sheet jsonb`
  - `create_order(…12 existing args…, p_sheet jsonb default null)` and `update_order(…9 existing args…, p_sheet jsonb default null)`
  - `p_sheet` input: `[{ person_id, garments: [{ garment_type_id, values }] }]`
  - stored sheet: `[{ person_id, garments: [{ garment_type_id, garment, fields: [{ id, label, type, value }] }] }]`

- [ ] **Step 1: Write the failing tests**

Create `tests/db/order-sheet.test.ts`:

```ts
import { randomUUID } from 'node:crypto'
import { withUser, type Q } from './helpers'

const inches = (v: number) => ({ v, loose: false })

async function setUp(q: Q) {
  const mobile = `97${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
  const [customer] = await q(`select * from create_customer($1, 'Sheet Test')`, [mobile])
  const field = async (garment: string, label: string) => {
    const [row] = await q(
      `select f.id, f.garment_type_id from measurement_fields f join garment_types g on g.id = f.garment_type_id
        where g.name = $1 and f.label = $2`,
      [garment, label],
    )
    return row as { id: string; garment_type_id: string }
  }
  const chest = await field('Shirt', 'Chest')
  const length = await field('Kurta', 'Length')
  return {
    accountId: customer.account_id as string,
    personId: customer.person_id as string,
    shirt: chest.garment_type_id,
    chest: chest.id,
    kurta: length.garment_type_id,
    kurtaLength: length.id,
  }
}
type Ctx = Awaited<ReturnType<typeof setUp>>

const sheetOf = (c: Ctx, chest: number, kurtaLength: number, personId = c.personId) => [
  {
    person_id: personId,
    garments: [
      { garment_type_id: c.shirt, values: { [c.chest]: inches(chest) } },
      { garment_type_id: c.kurta, values: { [c.kurtaLength]: inches(kurtaLength) } },
    ],
  },
]
const kurtaItem = (c: Ctx, length: number) => ({
  person_id: c.personId, garment_type_id: c.kurta, qty: 1, rate_paise: 0, values: { [c.kurtaLength]: inches(length) },
})

async function book(q: Q, c: Ctx, items: unknown[], sheet: unknown, clientRef: string = randomUUID()) {
  const [row] = await q(
    `select * from create_order($1, $2, '2027-01-02', '2027-01-09', 0, '', $3::jsonb, 0, 'cash', null, null, null, $4::jsonb)`,
    [clientRef, c.accountId, JSON.stringify(items), sheet === null ? null : JSON.stringify(sheet)],
  )
  return row.order_id as string
}
const edit = (q: Q, orderId: string, items: unknown[], sheet: unknown) =>
  q(`select update_order($1, '2027-01-02', '2027-01-09', 0, '', $2::jsonb, null, null, null, $3::jsonb)`, [
    orderId, JSON.stringify(items), JSON.stringify(sheet),
  ])
const savedSheet = async (q: Q, orderId: string) =>
  (await q(`select measurement_sheet from orders where id = $1`, [orderId]))[0].measurement_sheet
const current = async (q: Q, personId: string, garmentId: string) =>
  (await q(`select "values" from person_current_measurements where person_id = $1 and garment_type_id = $2`, [personId, garmentId]))[0]?.values
const measureAgain = (q: Q, personId: string, garmentId: string, fieldId: string, v: number) =>
  q(`select save_measurements($1, $2, $3::jsonb)`, [personId, garmentId, JSON.stringify({ [fieldId]: inches(v) })])
const itemsOf = (q: Q, orderId: string) => q(`select id, measurements from order_items where order_id = $1 order by sort_order`, [orderId])

it('keeps the whole sheet with the order, and what was measured but not ordered as the current measurements', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))

    const [person] = await savedSheet(q, orderId)
    expect(person.person_id).toBe(c.personId)
    expect(person.garments).toEqual([
      { garment_type_id: c.shirt, garment: 'Shirt', fields: [{ id: c.chest, label: 'Chest', type: 'number', value: inches(33.5) }] },
      { garment_type_id: c.kurta, garment: 'Kurta', fields: [{ id: c.kurtaLength, label: 'Length', type: 'number', value: inches(39.5) }] },
    ])
    expect(await current(q, c.personId, c.shirt)).toEqual({ [c.chest]: inches(33.5) })
    const [item] = await itemsOf(q, orderId)
    expect(item.measurements.fields).toHaveLength(1)
  })
})

it('marks an order booked without a sheet as Detailed, and one with an empty sheet as Simple', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    expect(await savedSheet(q, await book(q, c, [kurtaItem(c, 39.5)], null))).toBeNull()
    expect(await savedSheet(q, await book(q, c, [kurtaItem(c, 39.5)], []))).toEqual([])
  })
})

it('keeps a person without measurements, and leaves out garments without values', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [{ ...kurtaItem(c, 39.5), values: null }], [
      { person_id: c.personId, garments: [{ garment_type_id: c.shirt, values: {} }] },
    ])
    expect(await savedSheet(q, orderId)).toEqual([{ person_id: c.personId, garments: [] }])
  })
})

it('an edit that leaves the sheet alone keeps newer measurements, even when a garment is added', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [{ ...kurtaItem(c, 39.5), garment_type_id: c.shirt, values: { [c.chest]: inches(33.5) } }], sheetOf(c, 33.5, 39.5))
    await measureAgain(q, c.personId, c.shirt, c.chest, 36)
    await measureAgain(q, c.personId, c.kurta, c.kurtaLength, 41)
    await q(`update measurement_fields set label = 'Chest (round)' where id = $1`, [c.chest])

    const [shirt] = await itemsOf(q, orderId)
    const shirtItem = { id: shirt.id, person_id: c.personId, garment_type_id: c.shirt, qty: 2, rate_paise: 0, values: { [c.chest]: inches(33.5) } }
    await edit(q, orderId, [shirtItem, kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))

    expect(await current(q, c.personId, c.shirt)).toEqual({ [c.chest]: inches(36) })
    expect(await current(q, c.personId, c.kurta)).toEqual({ [c.kurtaLength]: inches(41) })
    // The untouched garment keeps the label it was booked with.
    expect((await savedSheet(q, orderId))[0].garments[0].fields[0].label).toBe('Chest')
  })
})

it('an edit saves only the garment that changed as the new current measurements', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))
    await measureAgain(q, c.personId, c.kurta, c.kurtaLength, 41)
    const [item] = await itemsOf(q, orderId)

    await edit(q, orderId, [{ ...kurtaItem(c, 39.5), id: item.id }], sheetOf(c, 34, 39.5))

    expect(await current(q, c.personId, c.shirt)).toEqual({ [c.chest]: inches(34) })
    expect(await current(q, c.personId, c.kurta)).toEqual({ [c.kurtaLength]: inches(41) })
    expect((await savedSheet(q, orderId))[0].garments[0].fields[0].value).toEqual(inches(34))
  })
})

it('keeps the sheet when update_order is called without one', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))
    const before = await savedSheet(q, orderId)
    const [item] = await itemsOf(q, orderId)
    await q(`select update_order($1, '2027-01-02', '2027-01-10', 0, '', $2::jsonb, null, null, null)`, [
      orderId, JSON.stringify([{ ...kurtaItem(c, 39.5), id: item.id }]),
    ])
    expect(await savedSheet(q, orderId)).toEqual(before)
  })
})

it('refuses a sheet for someone else, with a field of another garment, or with a bad value', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const other = await setUp(q)
    const items = [kurtaItem(c, 39.5)]
    const shirtWith = (values: unknown) => [{ person_id: c.personId, garments: [{ garment_type_id: c.shirt, values }] }]
    await expect(book(q, c, items, sheetOf(c, 33.5, 39.5, other.personId))).rejects.toThrow(/person_not_in_account/)
    await expect(book(q, c, items, shirtWith({ [c.kurtaLength]: inches(39) }))).rejects.toThrow(/unknown_field/)
    await expect(book(q, c, items, shirtWith({ [c.chest]: { v: 'wide' } }))).rejects.toThrow(/bad_value/)
    await expect(book(q, c, items, [{ person_id: c.personId, garments: [{ garment_type_id: randomUUID(), values: {} }] }])).rejects.toThrow(/unknown_garment/)
  })
})

it('a repeated save returns the same order', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const ref = randomUUID()
    const first = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5), ref)
    expect(await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5), ref)).toBe(first)
  })
})
```

Append to `tests/db/settings.test.ts`:

```ts
it('books orders the detailed way until the shop picks Simple, and takes only the flows it knows', async () => {
  await withUser({ member: true }, async (q) => {
    const [row] = await q(`select column_default from information_schema.columns
      where table_name = 'shop_settings' and column_name = 'order_flow'`)
    expect(row?.column_default).toContain('detailed')
    await q(`update shop_settings set order_flow = 'simple'`)
    await expect(q(`update shop_settings set order_flow = 'quick'`)).rejects.toThrow(/check/)
  })
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npm run test:db -- tests/db/order-sheet.test.ts tests/db/settings.test.ts`
Expected: FAIL, `function create_order(...) does not exist` and an undefined `column_default`.

- [ ] **Step 3: Write the migration**

Create `db/migrations/20270102000014_simple_order_flow.sql` starting with:

```sql
-- The Simple order flow: every measurement on one sheet, then quantity and payment.
--
-- orders.measurement_sheet is null for an order booked the detailed way. Anything else, an empty
-- list included, is a Simple order, and holds the sheet as it was when the order was booked:
--   [{ person_id, garments: [{ garment_type_id, garment, fields: [{ id, label, type, value }] }] }]

alter table public.shop_settings
  add column order_flow text not null default 'detailed' check (order_flow in ('detailed', 'simple'));

alter table public.orders
  add column measurement_sheet jsonb check (measurement_sheet is null or jsonb_typeof(measurement_sheet) = 'array');

-- Checks a sheet as typed: [{ person_id, garments: [{ garment_type_id, values }] }]. Null is fine: no sheet.
create or replace function private.check_sheet(p_account_id uuid, p_sheet jsonb)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_person jsonb;
  v_garment jsonb;
begin
  if p_sheet is null then
    return;
  end if;
  if jsonb_typeof(p_sheet) <> 'array' then
    raise exception 'bad_value' using errcode = 'P0001';
  end if;
  for v_person in select e from jsonb_array_elements(p_sheet) e loop
    if not exists (
      select 1 from public.people p
      where p.id = (v_person ->> 'person_id')::uuid
        and p.account_id = p_account_id
    ) then
      raise exception 'person_not_in_account' using errcode = 'P0001';
    end if;
    for v_garment in select e from jsonb_array_elements(v_person -> 'garments') e loop
      if not exists (select 1 from public.garment_types g where g.id = (v_garment ->> 'garment_type_id')::uuid) then
        raise exception 'unknown_garment' using errcode = 'P0001';
      end if;
      perform private.check_measurement_values((v_garment ->> 'garment_type_id')::uuid, v_garment -> 'values');
    end loop;
  end loop;
end;
$$;

-- One garment of a saved sheet, or null.
create or replace function private.sheet_garment(p_saved jsonb, p_person_id text, p_garment_type_id text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select g.e
  from jsonb_array_elements(coalesce(p_saved, '[]'::jsonb)) as p (e)
  cross join lateral jsonb_array_elements(p.e -> 'garments') as g (e)
  where p.e ->> 'person_id' = p_person_id
    and g.e ->> 'garment_type_id' = p_garment_type_id
  limit 1;
$$;

-- The copy kept on the order. A garment whose values did not change keeps its old entry, labels included.
create or replace function private.freeze_sheet(p_sheet jsonb, p_saved jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case when p_sheet is null then null else coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'person_id', p.e ->> 'person_id',
        'garments', coalesce((
          select jsonb_agg(
            case
              when private.snapshot_values(s.entry) = g.e -> 'values' then s.entry
              else jsonb_build_object('garment_type_id', gt.id) || private.item_snapshot(gt.id, g.e -> 'values')
            end
            order by gt.sort_order, gt.name
          )
          from jsonb_array_elements(p.e -> 'garments') as g (e)
          join public.garment_types gt on gt.id = (g.e ->> 'garment_type_id')::uuid
          cross join lateral (
            select private.sheet_garment(p_saved, p.e ->> 'person_id', g.e ->> 'garment_type_id') as entry
          ) s
          where private.clean_values(g.e -> 'values') is not null
        ), '[]'::jsonb)
      )
      order by p.n
    )
    from jsonb_array_elements(p_sheet) with ordinality as p (e, n)
  ), '[]'::jsonb) end;
$$;

-- What was typed on the sheet becomes the person's current measurements. p_saved is the order's sheet
-- before an edit: garments that did not change are skipped, so an old order cannot replace newer measurements.
create or replace function private.save_sheet_measurements(p_order_id uuid, p_sheet jsonb, p_saved jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_person text;
  v_garment text;
  v_values jsonb;
begin
  for v_person, v_garment, v_values in
    select p.e ->> 'person_id', g.e ->> 'garment_type_id', private.clean_values(g.e -> 'values')
    from jsonb_array_elements(coalesce(p_sheet, '[]'::jsonb)) as p (e)
    cross join lateral jsonb_array_elements(p.e -> 'garments') as g (e)
  loop
    if private.snapshot_values(private.sheet_garment(p_saved, v_person, v_garment)) is distinct from v_values then
      perform private.save_order_measurements(p_order_id, v_person::uuid, v_garment::uuid, v_values);
    end if;
  end loop;
end;
$$;

-- Both functions are replaced with one more argument, the sheet. It defaults to null in both:
-- create_order then books a Detailed order, and update_order leaves the saved sheet as it is.
drop function public.create_order(uuid, uuid, date, date, integer, text, jsonb, integer, public.payment_method, integer, uuid, text);
drop function public.update_order(uuid, date, date, integer, text, jsonb, integer, uuid, text);
```

- [ ] **Step 4: Add the two save functions**

Below that, copy both complete statements from `db/migrations/20261222000012_tailors.sql`: `create or replace function public.create_order(…)` (it starts on line 61) and `create or replace function public.update_order(…)` (it starts on line 157), each through its closing `$$;`. Do not edit migration 12. Make these changes **in the copies**, and no others.

In `create_order`:

```sql
-- 1. signature: replace the last argument line with
  p_tailor_name text default null,
  p_sheet jsonb default null
-- 2. declare: add
  v_sheet jsonb := nullif(p_sheet, 'null'::jsonb);
-- 3. directly after "perform private.check_order_input(…);" add
  perform private.check_sheet(p_account_id, v_sheet);
-- 4. insert into public.orders: the column list ends with
     tailor_id, tailor_name, measurement_sheet)
--    and the values end with
    p_tailor_id,
    v_tailor_name,
    private.freeze_sheet(v_sheet, null)
-- 5. directly after the items loop's "end loop;" add
  perform private.save_sheet_measurements(v_order_id, v_sheet, null);
```

In `update_order`:

```sql
-- 1. signature: replace the last argument line with
  p_tailor_name text,
  p_sheet jsonb default null
-- 2. declare: add
  v_sheet jsonb := nullif(p_sheet, 'null'::jsonb);
  v_saved_sheet jsonb;
-- 3. replace the first select's first line with
  select o.account_id, o.status, o.measurement_sheet into v_account_id, v_status, v_saved_sheet
-- 4. directly after "perform private.check_order_input(…);" add
  perform private.check_sheet(v_account_id, v_sheet);
-- 5. in "update public.orders o set", before "updated_at = now()", add
      measurement_sheet = case when v_sheet is null then o.measurement_sheet else private.freeze_sheet(v_sheet, v_saved_sheet) end,
-- 6. replace the condition around save_order_measurements at the end of the loop with
    -- On a Simple order the sheet decides what is saved: a garment added from an old sheet is not a new measurement.
    if v_changed and v_garment is not null and v_sheet is null then
-- 7. directly after the items loop's last "end loop;" add
  perform private.save_sheet_measurements(p_order_id, v_sheet, v_saved_sheet);
```

- [ ] **Step 5: Apply to the test database and run all database tests**

Confirm the target is the test database first. This prints host names only:

```bash
node --env-file=.env.test.local -e "for (const k of ['DATABASE_URL','TEST_DATABASE_URL']) console.log(k, new URL(process.env[k]).host)"
node --env-file=.env.local -e "console.log('LIVE', new URL(process.env.DATABASE_URL).host)"
```

Expected: the first two match each other, and neither is the LIVE host. Stop if that is not so. Then:

```bash
node --env-file=.env.test.local scripts/migrate.mjs
npm run test:db
```

Expected: `applied 20270102000014_simple_order_flow.sql`, then every database test passes, old ones included. (`tests/db/export.test.ts` covers the JSON backup, which reads `select *`, so the new columns are in it.)

- [ ] **Step 6: Commit**

```bash
git add db/migrations/20270102000014_simple_order_flow.sql tests/db
git commit -m "Simple order flow: the setting and the measurement sheet in the database"
```

---

### Task 2: The Order flow setting

**Files:**
- Modify: `src/lib/order-schema.ts`, `src/server/settings.ts`, `src/app/(app)/settings/actions.ts:307-330`, `src/app/(app)/settings/slip-paper-picker.tsx`, `src/app/(app)/settings/page.tsx`
- Create: `src/app/(app)/settings/choice-row.tsx`, `src/app/(app)/settings/order-flow-picker.tsx`
- Test: `tests/components/settings.test.tsx`

**Interfaces:**
- Produces: `ORDER_FLOWS`, `type OrderFlow = 'detailed' | 'simple'` in `order-schema.ts`; `getOrderFlow(db: DB): Promise<OrderFlow>`; `ShopSettings.orderFlow: OrderFlow`; `setOrderFlowAction(flow: OrderFlow): Promise<ActionResult<null>>`.

- [ ] **Step 1: Write the failing test**

In `tests/components/settings.test.tsx`, import `OrderFlowPicker` from `@/app/(app)/settings/order-flow-picker`, add `setOrderFlowAction: vi.fn(),` to the hoisted `actions`, and append:

```tsx
describe('Order flow', () => {
  const pressed = () =>
    within(screen.getByRole('group', { name: 'Order flow' })).getAllByRole('button', { pressed: true }).map((button) => button.textContent)

  it('switches to Simple at once and saves it', async () => {
    actions.setOrderFlowAction.mockImplementation(stillSaving)
    const user = userEvent.setup()
    render(<OrderFlowPicker flow="detailed" />)
    expect(pressed()).toEqual(['Detailed'])

    await user.click(screen.getByRole('button', { name: 'Simple' }))

    expect(pressed()).toEqual(['Simple'])
    expect(actions.setOrderFlowAction).toHaveBeenCalledWith('simple')
  })

  it('goes back when it was not saved', async () => {
    actions.setOrderFlowAction.mockResolvedValue({ ok: false, error: 'Not saved. Check internet and try again.' })
    const user = userEvent.setup()
    render(<OrderFlowPicker flow="detailed" />)

    await user.click(screen.getByRole('button', { name: 'Simple' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    await waitFor(() => expect(pressed()).toEqual(['Detailed']))
  })
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test -- tests/components/settings.test.tsx`
Expected: FAIL, cannot resolve `order-flow-picker`.

- [ ] **Step 3: Implement**

`src/lib/order-schema.ts`, after `PricingMode`:

```ts
/** How an order is typed: items, then each garment's measurements, then payment; or one measurement sheet, then quantity and payment. */
export const ORDER_FLOWS = ['detailed', 'simple'] as const
export type OrderFlow = (typeof ORDER_FLOWS)[number]
```

`src/server/settings.ts`: add `OrderFlow` to the type import from `order-schema`, then:

```ts
/** How new orders are typed. Saved orders keep the flow they were made in. */
export async function getOrderFlow(db: DB): Promise<OrderFlow> {
  const [row] = await db.query<{ order_flow: string }>('select order_flow from public.shop_settings where id = 1')
  return row?.order_flow === 'simple' ? 'simple' : 'detailed'
}
```

Add `orderFlow: OrderFlow` to `ShopSettings`. In `getShopSettings`, add `getOrderFlow(db)` after `getPricingMode(db)` in the `Promise.all`, name it `orderFlow` in the destructuring (`[shop, pricing, orderFlow, slip, last, lastGood]`), and return it.

`src/app/(app)/settings/actions.ts`: import `ORDER_FLOWS` and `type OrderFlow`. Rename `savePrintChoice` to `saveChoice` (its two callers too), widen its column type to `'slip_paper' | 'slip_text_size' | 'order_flow'`, and add:

```ts
/** How new orders are typed: the detailed three steps, or one measurement sheet and then quantity and payment. */
export async function setOrderFlowAction(flow: OrderFlow): Promise<ActionResult<null>> {
  return saveChoice('order_flow', z.enum(ORDER_FLOWS).safeParse(flow).data)
}
```

`src/app/(app)/settings/choice-row.tsx`: move `ChoiceProps` and `Choice` here from the end of `slip-paper-picker.tsx`, unchanged apart from the name and export:

```tsx
'use client'

import { useId } from 'react'
import { cn } from '@/lib/utils'

type Props<T extends string> = {
  label: string
  hint: string
  options: readonly T[]
  labels: Record<T, string>
  picked: T
  onPick: (next: T) => void
}

/** A setting with a few options side by side, one of them picked. */
export function ChoiceRow<T extends string>({ label, hint, options, labels, picked, onPick }: Props<T>) {
  const id = useId()
  return (
    <div className="grid gap-2 px-4 py-3">
      <div className="grid gap-0.5">
        <p id={id} className="text-base font-medium">
          {label}
        </p>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <div role="group" aria-labelledby={id} aria-describedby={`${id}-hint`} className="flex gap-1 rounded-xl bg-muted p-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={picked === option}
            onClick={() => onPick(option)}
            className={cn(
              'h-11 flex-1 rounded-lg text-base font-medium transition-colors',
              picked === option ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
            )}
          >
            {labels[option]}
          </button>
        ))}
      </div>
    </div>
  )
}
```

In `slip-paper-picker.tsx`, delete the moved code, import `ChoiceRow`, use it for both `<Choice` elements, and drop the unused `useId` and `cn` imports.

`src/app/(app)/settings/order-flow-picker.tsx`:

```tsx
'use client'

import { useOptimistic, useRef, useTransition } from 'react'
import { toast } from 'sonner'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { ORDER_FLOWS, type OrderFlow } from '@/lib/order-schema'
import { setOrderFlowAction } from './actions'
import { ChoiceRow } from './choice-row'

const LABELS: Record<OrderFlow, string> = { detailed: 'Detailed', simple: 'Simple' }

/** How new orders are typed. */
export function OrderFlowPicker({ flow }: { flow: OrderFlow }) {
  const [shown, setShown] = useOptimistic(flow)
  const [, startTransition] = useTransition()
  // Saves run in the order of the taps, so the last tap is what stays saved.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function pick(next: OrderFlow) {
    startTransition(async () => {
      setShown(next)
      const run = queue.current.then(() => setOrderFlowAction(next).catch(() => null))
      queue.current = run
      const result = await run
      if (!result?.ok) toast.error(result?.error ?? NOT_SAVED_MESSAGE)
    })
  }

  return (
    <div className="rounded-xl border bg-card">
      <ChoiceRow
        label="Order flow"
        hint="Simple: all measurements on one page, then quantity and payment. Saved orders stay as they are."
        options={ORDER_FLOWS}
        labels={LABELS}
        picked={shown}
        onPick={pick}
      />
    </div>
  )
}
```

`src/app/(app)/settings/page.tsx`: import it and add before the Pricing section:

```tsx
      <Section label="Booking orders">
        <OrderFlowPicker flow={shop.orderFlow} />
      </Section>
```

- [ ] **Step 4: Run the tests**

Run: `npm test -- tests/components/settings.test.tsx && npm run typecheck`
Expected: PASS, the slip paper tests included. If a test fixture typed `ShopSettings` fails the type check, add `orderFlow: 'detailed'` to it.

- [ ] **Step 5: Commit**

```bash
git add src tests && git commit -m "Order flow setting: Detailed or Simple"
```

---

### Task 3: Sheet and draft logic

**Files:**
- Create: `src/lib/measurement-sheet.ts`
- Modify: `src/lib/order-schema.ts`, `src/lib/order-draft.ts`
- Test: `tests/unit/measurement-sheet.test.ts` (new), `tests/unit/order-flow.test.ts` (new)

**Interfaces:**
- Consumes: `OrderFlow`, `ORDER_FLOWS` (Task 2).
- Produces, in `measurement-sheet.ts`:
  - `type SheetGarment = Snapshot & { garmentTypeId: string }`
  - `type SheetPerson = { personId: string; personName: string; garments: SheetGarment[] }`
  - `type ShownField = { id: string; label: string; shown: string }`
  - `type SheetParts = { blocks: { id: string; title: string; fields: ShownField[] }[]; singles: ShownField[] }`
  - `splitGarments<T extends { fields: readonly unknown[] }>(garments: readonly T[]): { blocks: T[]; singles: T[] }`
  - `singleLabel(garment: string, field: string): string`
  - `parseSheet(json: unknown, names: Record<string, string>): SheetPerson[] | null`
  - `sheetParts(garments: readonly SheetGarment[]): SheetParts`, `sheetLines(garments: readonly SheetGarment[]): string[]`
- Produces, in `order-schema.ts`: `orderSheetSchema`, `type OrderSheetInput`, optional `sheet` on `OrderInput` and `OrderEditInput`.
- Produces, in `order-draft.ts`: `OrderDraft.flow`, `emptyDraft(accountId, pricing?, flow?)`, `matchFlow(draft, flow)`, `sheetGroups(personId, garments): MeasureGroup[]`, `buildSheet(draft, context): OrderSheetInput`, `sheetBaselines(sheet, current, garments)`, and `BuildContext.selectable?` / `BuildContext.onSheet?` (both `readonly string[]`).

- [ ] **Step 1: Write the failing tests**

Create `tests/unit/measurement-sheet.test.ts`:

```ts
import { parseSheet, sheetLines, sheetParts, singleLabel, splitGarments, type SheetGarment } from '@/lib/measurement-sheet'

const inches = (id: string, label: string, v: number | null) => ({ id, label, type: 'number' as const, value: v === null ? null : { v, loose: false } })
const shirt: SheetGarment = { garmentTypeId: 'shirt', garment: 'Shirt', fields: [inches('l', 'Length', 29.5), inches('c', 'Chest', 33.5), inches('x', 'Seat', null)] }
const kurta: SheetGarment = { garmentTypeId: 'kurta', garment: 'Kurta', fields: [inches('k', 'Length', 39.5)] }

it('gives a garment with several fields a block, one field a single box, and leaves out one with none', () => {
  const garments = [{ name: 'Koti', fields: [1] }, { name: 'Pant', fields: [1, 2] }, { name: 'Cap', fields: [] }]
  expect(splitGarments(garments)).toEqual({ blocks: [garments[1]], singles: [garments[0]] })
})

it('names a single box after its garment, and after its field too when that is not the length', () => {
  expect(singleLabel('Kurta', 'Length')).toBe('Kurta')
  expect(singleLabel('Kurta', ' length ')).toBe('Kurta')
  expect(singleLabel('Kurta', 'Collar type')).toBe('Kurta · Collar type')
})

it('shows the filled measurements: blocks, then the single ones', () => {
  expect(sheetParts([kurta, shirt])).toEqual({
    blocks: [{ id: 'shirt', title: 'Shirt', fields: [{ id: 'l', label: 'Length', shown: '29.5' }, { id: 'c', label: 'Chest', shown: '33.5' }] }],
    singles: [{ id: 'kurta', label: 'Kurta', shown: '39.5' }],
  })
  expect(sheetLines([kurta, shirt])).toEqual(['Shirt: Length 29.5 · Chest 33.5', 'Kurta 39.5'])
  expect(sheetLines([])).toEqual([])
})

it('reads a saved sheet, and null for a detailed order', () => {
  const saved = [{ person_id: 'p1', garments: [{ garment_type_id: 'kurta', garment: 'Kurta', fields: kurta.fields }, 'broken'] }]
  expect(parseSheet(saved, { p1: 'Ravi' })).toEqual([{ personId: 'p1', personName: 'Ravi', garments: [kurta] }])
  expect(parseSheet([], {})).toEqual([])
  expect(parseSheet(null, {})).toBeNull()
})
```

Create `tests/unit/order-flow.test.ts`:

```ts
import type { GarmentDef } from '@/lib/measurement-values'
import {
  buildOrderInput, buildSheet, emptyDraft, groupKey, isBlankDraft, loadDraft, draftKey, matchFlow, sheetBaselines, sheetGroups,
  type BuildContext, type DraftItem,
} from '@/lib/order-draft'
import { orderInputSchema } from '@/lib/order-schema'

const ACCOUNT = 'a0000000-0000-4000-8000-000000000001'
const RAVI = 'b0000000-0000-4000-8000-000000000001'
const MEERA = 'b0000000-0000-4000-8000-000000000002'
const SHIRT = 'c0000000-0000-4000-8000-000000000001'
const KURTA = 'c0000000-0000-4000-8000-000000000002'
const OLD_GARMENT = 'c0000000-0000-4000-8000-000000000009'
const CHEST = 'd0000000-0000-4000-8000-000000000001'
const LENGTH = 'd0000000-0000-4000-8000-000000000002'
const OLD_FIELD = 'd0000000-0000-4000-8000-000000000009'
const inches = (v: number) => ({ v, loose: false })

const garments: GarmentDef[] = [
  { id: SHIRT, name: 'Shirt', fields: [{ id: CHEST, label: 'Chest', type: 'number', choices: null }] },
  { id: KURTA, name: 'Kurta', fields: [{ id: LENGTH, label: 'Length', type: 'number', choices: null }] },
]
const kurtaFor = (personId: string): DraftItem => ({ key: 'k1', personId, garmentTypeId: KURTA, itemName: 'Kurta', qty: 1, ratePaise: null, notes: '' })
const context = (over: Partial<BuildContext> = {}): BuildContext => ({
  garments, baselines: {}, today: '2027-01-02', keepHiddenValues: false, selectable: [RAVI, MEERA], ...over,
})

describe('the draft', () => {
  beforeEach(() => localStorage.clear())

  it('starts on the measurements when the flow is Simple', () => {
    expect(emptyDraft(ACCOUNT)).toMatchObject({ flow: 'detailed', step: 1 })
    expect(emptyDraft(ACCOUNT, 'item', 'simple')).toMatchObject({ flow: 'simple', step: 2 })
  })

  it('counts an older draft as Detailed', () => {
    const { flow: _flow, ...older } = { ...emptyDraft(ACCOUNT), items: [kurtaFor(RAVI)] }
    localStorage.setItem(draftKey(ACCOUNT), JSON.stringify(older))
    expect(loadDraft(ACCOUNT)?.flow).toBe('detailed')
  })

  it('moves to the other flow with everything typed, on its first page', () => {
    const draft = { ...emptyDraft(ACCOUNT), step: 3 as const, items: [kurtaFor(RAVI)], measureTexts: { [groupKey(RAVI, KURTA)]: { [LENGTH]: '39.5' } } }
    expect(matchFlow(draft, 'simple')).toEqual({ ...draft, flow: 'simple', step: 2 })
    expect(matchFlow({ ...draft, flow: 'simple' }, 'detailed')).toEqual({ ...draft, step: 1 })
    expect(matchFlow(draft, 'detailed')).toBe(draft)
  })

  it('is worth keeping with only measurements typed in the Simple flow', () => {
    const typed = (text: string) => ({ ...emptyDraft(ACCOUNT, 'item', 'simple'), measureTexts: { [groupKey(RAVI, SHIRT)]: { [CHEST]: text } } })
    expect(isBlankDraft(typed('33.5'))).toBe(false)
    expect(isBlankDraft(typed(' '))).toBe(true)
  })
})

describe('the sheet sent with a Simple order', () => {
  const simple = (over = {}) => ({ ...emptyDraft(ACCOUNT, 'item', 'simple'), deliveryDate: '2027-01-09', items: [kurtaFor(RAVI)], ...over })

  it('has every measured garment of the people ordering, ordered or not', () => {
    const baselines = { [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) }, [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) } }
    const draft = simple({ measureTexts: { [groupKey(RAVI, KURTA)]: { [LENGTH]: '39.5' } } })
    expect(buildSheet(draft, context({ baselines }))).toEqual([
      { personId: RAVI, garments: [
        { garmentTypeId: SHIRT, values: { [CHEST]: inches(33.5) } },
        { garmentTypeId: KURTA, values: { [LENGTH]: inches(39.5) } },
      ] },
    ])
  })

  it('has someone who was only measured, but not when nothing really changed', () => {
    const baselines = { [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) } }
    const typed = (text: string) => simple({ measureTexts: { [groupKey(MEERA, SHIRT)]: { [CHEST]: text } } })
    expect(buildSheet(typed('31'), context({ baselines })).map((person) => person.personId)).toEqual([RAVI, MEERA])
    expect(buildSheet(typed('30.0'), context({ baselines })).map((person) => person.personId)).toEqual([RAVI])
  })

  it('keeps archived fields and garments of the saved sheet when editing', () => {
    const baselines = {
      [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5), [OLD_FIELD]: inches(12) },
      [groupKey(RAVI, OLD_GARMENT)]: { [OLD_FIELD]: inches(20) },
    }
    expect(buildSheet(simple(), context({ baselines, keepHiddenValues: true, onSheet: [RAVI] }))).toEqual([
      { personId: RAVI, garments: [
        { garmentTypeId: SHIRT, values: { [OLD_FIELD]: inches(12), [CHEST]: inches(33.5) } },
        { garmentTypeId: OLD_GARMENT, values: { [OLD_FIELD]: inches(20) } },
      ] },
    ])
  })

  it('keeps someone only measured on the saved sheet, unless they moved to another number', () => {
    const editing = { keepHiddenValues: true, onSheet: [RAVI, MEERA] }
    expect(buildSheet(simple(), context(editing)).map((person) => person.personId)).toEqual([RAVI, MEERA])
    expect(buildSheet(simple(), context({ ...editing, selectable: [RAVI] })).map((person) => person.personId)).toEqual([RAVI])
  })

  it('goes with a Simple order only, and passes the schema', () => {
    const input = buildOrderInput(simple(), context())
    expect(input.sheet).toEqual([{ personId: RAVI, garments: [] }])
    expect(orderInputSchema.safeParse(input).success).toBe(true)
    expect(buildOrderInput({ ...simple(), flow: 'detailed' }, context())).not.toHaveProperty('sheet')
  })
})

it('makes one group per garment that has fields', () => {
  expect(sheetGroups(RAVI, [...garments, { id: OLD_GARMENT, name: 'Cap', fields: [] }]).map((group) => group.key)).toEqual([
    groupKey(RAVI, SHIRT), groupKey(RAVI, KURTA),
  ])
})

it('an edit starts from the saved sheet, and from current measurements only for people not on it', () => {
  const sheet = [{ personId: RAVI, personName: 'Ravi', garments: [
    { garmentTypeId: SHIRT, garment: 'Shirt', fields: [{ id: CHEST, label: 'Chest', type: 'number' as const, value: inches(33.5) }] },
  ] }]
  const current = {
    [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(36) },
    [groupKey(RAVI, KURTA)]: { [LENGTH]: inches(41) },
    [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) },
    [groupKey(MEERA, OLD_GARMENT)]: { [OLD_FIELD]: inches(9) },
  }
  expect(sheetBaselines(sheet, current, garments)).toEqual({
    [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) },
    [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) },
  })
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npm test -- tests/unit/measurement-sheet.test.ts tests/unit/order-flow.test.ts`
Expected: FAIL, cannot resolve `@/lib/measurement-sheet`, and missing exports.

- [ ] **Step 3: Write `src/lib/measurement-sheet.ts`**

```ts
/**
 * The measurement sheet of a Simple order: every garment of a person on one page, as in the paper book.
 * A garment with several measurements is a block of its own; one with a single measurement is one box.
 */
import { displayValue, parseSnapshot, type Snapshot } from './measurement-values'

export type SheetGarment = Snapshot & { garmentTypeId: string }
/** One person's sheet as saved with the order, with the labels it had then. */
export type SheetPerson = { personId: string; personName: string; garments: SheetGarment[] }

export type ShownField = { id: string; label: string; shown: string }
export type SheetParts = { blocks: { id: string; title: string; fields: ShownField[] }[]; singles: ShownField[] }

export function splitGarments<T extends { fields: readonly unknown[] }>(garments: readonly T[]): { blocks: T[]; singles: T[] } {
  return {
    blocks: garments.filter((garment) => garment.fields.length > 1),
    singles: garments.filter((garment) => garment.fields.length === 1),
  }
}

/** "Kurta" for its length, "Kurta · Collar type" for anything else. */
export function singleLabel(garment: string, field: string): string {
  return field.trim().toLowerCase() === 'length' ? garment : `${garment} · ${field}`
}

/** The filled measurements as they are written: blocks first, then the single ones together. */
export function sheetParts(garments: readonly SheetGarment[]): SheetParts {
  const filled = garments.map((garment) => ({
    id: garment.garmentTypeId,
    title: garment.garment,
    fields: garment.fields.flatMap((field): ShownField[] => {
      const shown = displayValue(field.type, field.value)
      return shown ? [{ id: field.id, label: field.label, shown }] : []
    }),
  }))
  const { blocks, singles } = splitGarments(filled)
  return {
    blocks,
    singles: singles.map(({ id, title, fields: [field] }) => ({ id, label: singleLabel(title, field.label), shown: field.shown })),
  }
}

/** The sheet as a few lines of text: "Shirt: Length 29.5 · Chest 33.5", then "Kurta 39.5 · Koti 26". */
export function sheetLines(garments: readonly SheetGarment[]): string[] {
  const { blocks, singles } = sheetParts(garments)
  const inLine = (fields: ShownField[]) => fields.map((field) => `${field.label} ${field.shown}`).join(' · ')
  return [...blocks.map((block) => `${block.title}: ${inLine(block.fields)}`), ...(singles.length > 0 ? [inLine(singles)] : [])]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads orders.measurement_sheet; null means the order was made the detailed way. */
export function parseSheet(json: unknown, names: Record<string, string>): SheetPerson[] | null {
  if (!Array.isArray(json)) return null
  return json.flatMap((person: unknown): SheetPerson[] => {
    if (!isRecord(person) || typeof person.person_id !== 'string' || !Array.isArray(person.garments)) return []
    const garments = person.garments.flatMap((garment: unknown): SheetGarment[] => {
      const snapshot = parseSnapshot(garment)
      if (!snapshot || !isRecord(garment) || typeof garment.garment_type_id !== 'string') return []
      return [{ garmentTypeId: garment.garment_type_id, ...snapshot }]
    })
    return [{ personId: person.person_id, personName: names[person.person_id] ?? '', garments }]
  })
}
```

- [ ] **Step 4: Extend the schema and the draft**

`src/lib/order-schema.ts`, before `orderFields`:

```ts
/** Every measurement of everyone on a Simple order, garments that are not ordered included. */
export const orderSheetSchema = z.array(
  z.object({
    personId: z.guid(),
    garments: z.array(z.object({ garmentTypeId: z.guid(), values: measurementValuesSchema })),
  }),
)
export type OrderSheetInput = z.infer<typeof orderSheetSchema>
```

Inside `orderFields`, after `items`:

```ts
  /** Only on a Simple order. Left out, a new order is a Detailed one and an edit keeps the sheet it has. */
  sheet: orderSheetSchema.optional(),
```

`src/lib/order-draft.ts`:

1. Import `ORDER_FLOWS`, `type OrderFlow`, `type OrderSheetInput` from `./order-schema`; `snapshotValues` from `./measurement-values`; `type SheetPerson` from `./measurement-sheet`.
2. In `draftSchema`, after `pricing`:

```ts
  /** The flow this was typed in. Drafts saved before there were two are Detailed. */
  flow: z.enum(ORDER_FLOWS).default('detailed'),
```

3. Replace the signature and the first lines of `emptyDraft`, and add the first-step constant above it:

```ts
/** The Simple flow has steps 2 and 3 only: the measurements, then quantity with the payment. */
const FIRST_STEP: Record<OrderFlow, OrderStep> = { detailed: 1, simple: 2 }

export function emptyDraft(accountId: string, pricing: PricingMode = 'item', flow: OrderFlow = 'detailed'): OrderDraft {
  return {
    clientRef: newClientRef(),
    accountId,
    step: FIRST_STEP[flow],
    pricing,
    flow,
```

4. Replace `isBlankDraft`:

```ts
/** Nothing worth keeping has been entered. In the Simple flow the measurements come first, so they count. */
export function isBlankDraft(draft: OrderDraft): boolean {
  const measured = draft.flow === 'simple' && Object.values(draft.measureTexts).some((texts) => Object.values(texts).some((text) => text.trim() !== ''))
  return !measured && draft.items.length === 0 && !draft.notes.trim() && !draft.deliveryDate && !draft.advancePaise && !draft.adjustmentPaise && !draft.totalPaise
}
```

5. After `matchPricing`:

```ts
/** A restored draft in the flow the shop uses now. Both flows keep what is typed the same way, so nothing is lost. */
export function matchFlow(draft: OrderDraft, flow: OrderFlow): OrderDraft {
  return draft.flow === flow ? draft : { ...draft, flow, step: FIRST_STEP[flow] }
}
```

6. After `measureGroups`:

```ts
/** Every garment a person can be measured for, for the sheet of the Simple flow. */
export function sheetGroups(personId: string, garments: readonly GarmentDef[]): MeasureGroup[] {
  return garments.filter((garment) => garment.fields.length > 0).map((garment) => ({ key: groupKey(personId, garment.id), personId, garment, qty: 0 }))
}

/**
 * Where the sheet starts when a Simple order is edited: as it was saved. Someone not on the saved sheet
 * starts from their current measurements. A garment left blank at booking stays blank, so saving an
 * untouched order changes nothing.
 */
export function sheetBaselines(
  sheet: readonly SheetPerson[],
  current: Record<string, StoredValues>,
  garments: readonly GarmentDef[],
): Record<string, StoredValues> {
  const onSheet = new Set(sheet.map((person) => person.personId))
  const inUse = new Set(garments.map((garment) => garment.id))
  const others = Object.entries(current).filter(([key]) => {
    const [personId, garmentTypeId] = key.split(':')
    return !onSheet.has(personId) && inUse.has(garmentTypeId)
  })
  const saved = sheet.flatMap((person) =>
    person.garments.map((garment) => [groupKey(person.personId, garment.garmentTypeId), snapshotValues(garment)] as const),
  )
  return Object.fromEntries([...others, ...saved])
}
```

7. Add to `BuildContext`:

```ts
  /** Simple flow: the family members on this mobile number, in their order. */
  selectable?: readonly string[]
  /** Simple flow, editing: who is on the sheet saved with the order. */
  onSheet?: readonly string[]
```

8. Before `buildOrderInput`:

```ts
/**
 * The sheet to save: everyone with a line on the order, everyone whose measurements were changed, and
 * whoever is already on the saved sheet. Someone who moved to another mobile number is left out, unless
 * they have a line (the save then says so).
 */
export function buildSheet(draft: OrderDraft, context: BuildContext): OrderSheetInput {
  const ordering = new Set(draft.items.map((item) => item.personId))
  const onSheet = new Set(context.onSheet ?? [])
  const changed = (personId: string) =>
    sheetGroups(personId, context.garments).some(({ key, garment: { fields } }) =>
      cardChanged(fields, cardTexts(draft, key, fields, context.baselines[key]), startTexts(fields, context.baselines[key])),
    )
  const people = [...new Set([...(context.selectable ?? []), ...ordering])].filter(
    (personId) => ordering.has(personId) || onSheet.has(personId) || changed(personId),
  )
  const byId = new Map(context.garments.map((garment) => [garment.id, garment]))

  return people.map((personId) => {
    const ids = new Set(byId.keys())
    if (context.keepHiddenValues) {
      // Garments archived since the order was booked stay on its sheet.
      for (const key of Object.keys(context.baselines)) {
        const [owner, garmentTypeId] = key.split(':')
        if (owner === personId) ids.add(garmentTypeId)
      }
    }
    return {
      personId,
      garments: [...ids].flatMap((garmentTypeId) => {
        const values = itemValues(draft, personId, garmentTypeId, byId.get(garmentTypeId), context)
        return values ? [{ garmentTypeId, values }] : []
      }),
    }
  })
}
```

9. In the object `buildOrderInput` returns, after `advanceMethod`:

```ts
    ...(draft.flow === 'simple' ? { sheet: buildSheet(draft, context) } : {}),
```

- [ ] **Step 5: Run the tests**

Run: `npm test -- tests/unit && npm run typecheck`
Expected: PASS, with `tests/unit/order-schema.test.ts` unchanged.

- [ ] **Step 6: Commit**

```bash
git add src/lib tests/unit && git commit -m "Simple order flow: the sheet and the draft"
```

---

### Task 4: Save and load the sheet

**Files:**
- Modify: `src/app/(app)/orders/actions.ts`, `src/server/orders.ts`, `tests/components/slip.test.tsx` (fixture only)
- Test: `tests/unit/order-actions.test.ts` (new)

**Interfaces:**
- Consumes: `OrderInput.sheet`, `OrderSheetInput`, `parseSheet`, `SheetPerson` (Task 3); `p_sheet` (Task 1).
- Produces: `OrderDetail.sheet: SheetPerson[] | null`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/order-actions.test.ts`:

```ts
import { createOrderAction, updateOrderAction } from '@/app/(app)/orders/actions'
import type { OrderInput } from '@/lib/order-schema'
import type { DB } from '@/server/db'
import { getOrder } from '@/server/orders'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@/server/db', () => ({ getDb: async () => ({ rpc }), getUserId: async () => 'u1' }))

const ORDER = 'f0000000-0000-4000-8000-000000000001'
const PERSON = 'b0000000-0000-4000-8000-000000000001'
const KURTA = 'c0000000-0000-4000-8000-000000000001'
const LENGTH = 'd0000000-0000-4000-8000-000000000001'
const values = { [LENGTH]: { v: 39.5, loose: false } }

const input: OrderInput = {
  clientRef: 'e0000000-0000-4000-8000-000000000001',
  accountId: 'a0000000-0000-4000-8000-000000000001',
  bookingDate: '2027-01-02', deliveryDate: '2027-01-09',
  adjustmentPaise: 0, fixedTotalPaise: null, tailorId: null, tailorName: null, notes: '',
  items: [{ personId: PERSON, garmentTypeId: KURTA, itemName: null, qty: 1, ratePaise: 0, values, notes: '' }],
  advancePaise: 0, advanceMethod: 'cash',
}
const sheet = [{ personId: PERSON, garments: [{ garmentTypeId: KURTA, values }] }]
const sent = [{ person_id: PERSON, garments: [{ garment_type_id: KURTA, values }] }]

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: [{ order_id: ORDER, slip_no: 1800 }], error: null })
})

it('sends the sheet of a Simple order, and none for a Detailed one', async () => {
  await createOrderAction({ ...input, sheet })
  expect(rpc).toHaveBeenLastCalledWith('create_order', expect.objectContaining({ p_sheet: sent }))
  await createOrderAction(input)
  expect(rpc).toHaveBeenLastCalledWith('create_order', expect.objectContaining({ p_sheet: null }))
  await updateOrderAction(ORDER, { ...input, sheet })
  expect(rpc).toHaveBeenLastCalledWith('update_order', expect.objectContaining({ p_sheet: sent }))
  await updateOrderAction(ORDER, input)
  expect(rpc).toHaveBeenLastCalledWith('update_order', expect.objectContaining({ p_sheet: null }))
})

it('loads the sheet with the names of the people on it', async () => {
  const fields = [{ id: LENGTH, label: 'Length', type: 'number', value: { v: 39.5, loose: false } }]
  const row = (measurement_sheet: unknown) => ({ id: ORDER, slip_no: 1800, status: 'booked', measurement_sheet, sheet_names: { [PERSON]: 'Ravi' } })
  const dbWith = (saved: unknown) =>
    ({ query: vi.fn(async (sql: string) => (sql.includes('from public.orders o') ? [row(saved)] : [])) }) as unknown as DB

  const simple = await getOrder(dbWith([{ person_id: PERSON, garments: [{ garment_type_id: KURTA, garment: 'Kurta', fields }] }]), ORDER)
  expect(simple?.sheet).toEqual([{ personId: PERSON, personName: 'Ravi', garments: [{ garmentTypeId: KURTA, garment: 'Kurta', fields }] }])
  expect((await getOrder(dbWith(null), ORDER))?.sheet).toBeNull()
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test -- tests/unit/order-actions.test.ts`
Expected: FAIL, no `p_sheet` in the call, `sheet` undefined.

- [ ] **Step 3: Implement**

`src/app/(app)/orders/actions.ts`: import `type OrderSheetInput`, add below `rpcItems`:

```ts
/** The sheet in the shape create_order and update_order read; null when the order has none. */
function rpcSheet(sheet: OrderSheetInput | undefined) {
  return (
    sheet?.map((person) => ({
      person_id: person.personId,
      garments: person.garments.map((garment) => ({ garment_type_id: garment.garmentTypeId, values: garment.values })),
    })) ?? null
  )
}
```

Add `p_sheet: rpcSheet(order.sheet),` after `p_tailor_name` in the `create_order` call and `p_sheet: rpcSheet(changes.sheet),` in the `update_order` call.

`src/server/orders.ts`: import `parseSheet, type SheetPerson` from `@/lib/measurement-sheet`. Add to `OrderDetail` after `items`:

```ts
  /** Every measurement taken with a Simple order, per person; null for a Detailed order. */
  sheet: SheetPerson[] | null
```

In `getOrder`, add `measurement_sheet: unknown` and `sheet_names: Record<string, string> | null` to the order row type, and extend its select list:

```sql
              o.fixed_total_paise, o.tailor_id, o.tailor_name, o.notes, o.updated_at, a.mobile, o.measurement_sheet,
              (select jsonb_object_agg(p.id, p.name) from public.people p
                where p.id::text in (select s ->> 'person_id' from jsonb_array_elements(o.measurement_sheet) s)) as sheet_names
```

Return `sheet: parseSheet(row.measurement_sheet, row.sheet_names ?? {}),` after `items`.

In `tests/components/slip.test.tsx`, add `sheet: null,` to the object built by `order()`.

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src tests && git commit -m "Simple order flow: save and load the sheet"
```

---

### Task 5: Page 1, the measurement sheet

The `.25 .5 .75 +` chips under a focused field need about 250 px, so two columns do not fit a phone. Each measurement is a row instead, label left and box right, as in the paper book.

**Files:**
- Modify: `src/components/measure-input.tsx`, `src/components/garment-measure-form.tsx`
- Create: `src/components/order-form/sheet-step.tsx`
- Test: `tests/components/sheet-step.test.tsx` (new)

**Interfaces:**
- Consumes: `splitGarments`, `singleLabel` (Task 3), `sheetGroups`, `MeasureGroup`, `measureCardPrefix(formId, key)`.
- Produces: `MeasureInput` prop `inline?: boolean`; `MeasureFields` prop `compact?: boolean`; `focusNextMeasureField(event: KeyboardEvent<HTMLElement>): void`; and

```ts
SheetStep(props: {
  formId: string; headingRef: Ref<HTMLHeadingElement>; people: OrderPerson[]; activePersonId: string
  groups: MeasureGroup[]   // of the active person
  textsOf: (group: MeasureGroup) => Record<string, string>
  showInvalid: boolean; fieldErrors: Record<string, string>
  onActivePerson: (personId: string) => void
  onChange: (key: string, fieldId: string, text: string) => void
})
```

- [ ] **Step 1: Write the failing test**

Create `tests/components/sheet-step.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { SheetStep } from '@/components/order-form/sheet-step'
import type { FieldDef, GarmentDef } from '@/lib/measurement-values'
import { sheetGroups } from '@/lib/order-draft'

const field = (id: string, label: string): FieldDef => ({ id, label, type: 'number', choices: null })
const garments: GarmentDef[] = [
  { id: 'kurta', name: 'Kurta', fields: [field('kl', 'Length')] },
  { id: 'pant', name: 'Pant', fields: [field('pl', 'Length'), field('pw', 'Waist')] },
  { id: 'shirt', name: 'Shirt', fields: [field('sl', 'Length'), field('sc', 'Chest')] },
  { id: 'cap', name: 'Cap', fields: [] },
]
const ravi = { id: 'ravi', name: 'Ravi' }
const meera = { id: 'meera', name: 'Meera' }

function Harness({ people = [ravi], showInvalid = false }: { people?: { id: string; name: string }[]; showInvalid?: boolean }) {
  const [active, setActive] = useState(people[0].id)
  const [texts, setTexts] = useState<Record<string, Record<string, string>>>({})
  return (
    <SheetStep
      formId="f" headingRef={null} people={people} activePersonId={active} groups={sheetGroups(active, garments)}
      textsOf={(group) => texts[group.key] ?? {}} showInvalid={showInvalid} fieldErrors={{}} onActivePerson={setActive}
      onChange={(key, id, text) => setTexts((current) => ({ ...current, [key]: { ...current[key], [id]: text } }))}
    />
  )
}
const box = (region: string, name: string) => within(screen.getByRole('region', { name: region })).getByRole('textbox', { name })

it('shows every garment open: blocks for several measurements, one box each for the others', () => {
  render(<Harness />)
  expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual(['Pant', 'Shirt', 'Other garments'])
  expect(box('Shirt', 'Chest')).toBeVisible()
  expect(box('Other garments', 'Kurta')).toBeVisible()
  expect(screen.queryByText('Cap')).not.toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Measurements for' })).not.toBeInTheDocument()
})

it('moves through the whole page with the keypad, from one block to the next', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.type(box('Pant', 'Waist'), '30.5{Enter}')
  expect(box('Shirt', 'Length')).toHaveFocus()
  await user.type(box('Shirt', 'Chest'), '33.5{Enter}')
  expect(box('Other garments', 'Kurta')).toHaveFocus()
})

it('has one sheet per family member', async () => {
  const user = userEvent.setup()
  render(<Harness people={[ravi, meera]} />)
  await user.type(box('Shirt', 'Chest'), '33.5')
  await user.click(screen.getByRole('button', { name: 'Meera' }))
  expect(box('Shirt', 'Chest')).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Ravi' }))
  expect(box('Shirt', 'Chest')).toHaveValue('33.5')
})

it('says what is wrong with a number it cannot read', async () => {
  const user = userEvent.setup()
  render(<Harness showInvalid />)
  await user.type(box('Other garments', 'Kurta'), '39.3')
  expect(screen.getByText('Use a number like 39, 39.25, 39.5 or 39.75')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test -- tests/components/sheet-step.test.tsx`
Expected: FAIL, cannot resolve `sheet-step`.

- [ ] **Step 3: Implement the compact row**

`src/components/measure-input.tsx`: add to `Props`:

```ts
  /** The label on the left and the box on the right, for a page with many measurements. */
  inline?: boolean
```

Take `inline = false` in the parameters and change three class names:

```tsx
    // the wrapper
    className={cn('grid gap-1.5', inline && 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-3', className)}
    // the chips' div
    className={cn('flex gap-2', inline && 'col-span-full justify-end')}
    // the message
    className={cn('text-sm font-medium text-destructive', inline && 'col-span-full text-right')}
```

`src/components/garment-measure-form.tsx`:

1. Move `nextFieldOnEnter` out of `MeasureFields` with the same body, as:

```ts
/** The keypad's Next/Enter goes to the next measurement inside the element this is on; it never saves. */
export function focusNextMeasureField(event: KeyboardEvent<HTMLElement>) {
  const target = event.target
  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(target instanceof HTMLInputElement)) return
  event.preventDefault()
  const inputs = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>('input[data-measure-field]'))
  const next = inputs[inputs.indexOf(target) + 1]
  if (next) next.focus()
  else target.blur()
}
```

2. Add to `MeasureFieldsProps`, and take `compact = false`:

```ts
  /** One garment among several on a page: rows with the label on the left. The page handles Next/Enter. */
  compact?: boolean
```

3. In `MeasureFields`:

```tsx
    <div className={cn('grid', compact ? 'gap-2' : 'gap-5')} onKeyDown={compact ? undefined : focusNextMeasureField}>
```

```ts
        const enterKeyHint = !compact && field === lastInputField ? 'done' : 'next'
```

Pass `inline={compact}` to `MeasureInput`. For the text field, the wrapper's class becomes:

```tsx
<div key={field.id} className={cn('grid gap-1.5', compact && 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-3')}>
```

and its error paragraph gets `cn('text-sm font-medium text-destructive', compact && 'col-span-full text-right')`.

- [ ] **Step 4: Write `src/components/order-form/sheet-step.tsx`**

```tsx
'use client'

import type { ReactNode, Ref } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { focusNextMeasureField, MeasureFields } from '@/components/garment-measure-form'
import { singleLabel, splitGarments } from '@/lib/measurement-sheet'
import type { MeasureGroup } from '@/lib/order-draft'
import type { OrderPerson } from './items-step'
import { measureCardPrefix } from './measure-step'

type Props = {
  formId: string
  headingRef: Ref<HTMLHeadingElement>
  people: OrderPerson[]
  activePersonId: string
  /** The garments of the person shown. */
  groups: MeasureGroup[]
  textsOf: (group: MeasureGroup) => Record<string, string>
  /** Show the shop-notation message under numbers that cannot be read. */
  showInvalid: boolean
  /** Messages from the server, by field id. */
  fieldErrors: Record<string, string>
  onActivePerson: (personId: string) => void
  onChange: (key: string, fieldId: string, text: string) => void
}

/** The Simple flow's first page: every measurement of one person, laid out like the paper book. */
export function SheetStep({ formId, headingRef, people, activePersonId, groups, textsOf, showInvalid, fieldErrors, onActivePerson, onChange }: Props) {
  const { blocks, singles } = splitGarments(groups.map((group) => ({ group, fields: group.garment.fields })))

  const fieldsOf = (group: MeasureGroup, fields: MeasureGroup['garment']['fields']) => (
    <MeasureFields
      key={group.key}
      compact
      fields={fields}
      texts={textsOf(group)}
      onChange={(fieldId, text) => onChange(group.key, fieldId, text)}
      showInvalid={showInvalid}
      fieldErrors={fieldErrors}
      idPrefix={measureCardPrefix(formId, group.key)}
    />
  )

  return (
    <div className="grid gap-4" onKeyDown={focusNextMeasureField}>
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        Measurements
      </h2>

      {people.length > 1 && (
        <div role="group" aria-label="Measurements for" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {people.map((person) => (
            <ChoiceChip key={person.id} pressed={person.id === activePersonId} onClick={() => onActivePerson(person.id)}>
              {person.name}
            </ChoiceChip>
          ))}
        </div>
      )}

      {blocks.map(({ group, fields }) => (
        <Block key={group.key} title={group.garment.name}>
          {fieldsOf(group, fields)}
        </Block>
      ))}
      {singles.length > 0 && (
        <Block title="Other garments">
          {singles.map(({ group, fields: [field] }) => fieldsOf(group, [{ ...field, label: singleLabel(group.garment.name, field.label) }]))}
        </Block>
      )}
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-2 rounded-xl border bg-card p-4">
      <h3 className="text-lg font-semibold">{title}</h3>
      {children}
    </section>
  )
}
```

- [ ] **Step 5: Run the tests**

Run: `npm test -- tests/components && npm run typecheck`
Expected: PASS, `garment-measure-form.test.tsx` unchanged.

- [ ] **Step 6: Commit**

```bash
git add src tests && git commit -m "Simple order flow: the measurement sheet page"
```

---

### Task 6: The quantity list

**Files:**
- Create: `src/components/order-form/item-fields.tsx`, `src/components/order-form/quantity-list.tsx`
- Modify: `src/components/order-form/items-step.tsx` (use the shared fields)
- Test: `tests/components/quantity-list.test.tsx` (new)

**Interfaces:**
- Produces, in `item-fields.tsx`:
  - `QtyStepper({ id, value, min = 1, hideLabel = false, onChange })`
  - `OtherNameField({ formId, item, autoFocus, error, onChange })`, `RateField({ formId, item, error, onChange })`, `RateTotal({ item })`, `NoteField({ formId, item, onChange })`, with `onChange: (patch: Partial<DraftItem>) => void`
- Produces:

```ts
QuantityList(props: {
  formId: string; headingRef: Ref<HTMLHeadingElement>; items: DraftItem[]; pricing: PricingMode
  people: OrderPerson[]; personNames: Record<string, string>; garments: GarmentDef[]; activePersonId: string
  errors: FormErrors; focusKey: string | null
  onActivePerson: (personId: string) => void
  /** key is null while the garment is not on the order; qty 0 takes it off. */
  onQty: (garmentTypeId: string, key: string | null, qty: number) => void
  onAddOther: () => void
  onChange: (key: string, patch: Partial<DraftItem>) => void
  onRemove: (key: string) => void
})
```

- [ ] **Step 1: Write the failing test**

Create `tests/components/quantity-list.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { QuantityList } from '@/components/order-form/quantity-list'
import type { DraftItem } from '@/lib/order-draft'
import type { PricingMode } from '@/lib/order-schema'

const garments = [{ id: 'shirt', name: 'Shirt', fields: [] }, { id: 'kurta', name: 'Kurta', fields: [] }]
const ravi = { id: 'ravi', name: 'Ravi' }
const meera = { id: 'meera', name: 'Meera' }
const line = (over: Partial<DraftItem> = {}): DraftItem => ({
  key: 'k1', personId: 'ravi', garmentTypeId: 'shirt', itemName: 'Shirt', qty: 2, ratePaise: 80000, notes: '', ...over,
})

function Harness({ start = [], people = [ravi], pricing = 'item', errors = {} }: {
  start?: DraftItem[]; people?: { id: string; name: string }[]; pricing?: PricingMode; errors?: Record<string, string>
}) {
  const [items, setItems] = useState(start)
  const [active, setActive] = useState('ravi')
  const add = (garmentTypeId: string | null, qty: number) =>
    setItems((now) => [...now, line({ key: `n${now.length}`, personId: active, garmentTypeId, itemName: '', qty, ratePaise: null })])
  const remove = (key: string) => setItems((now) => now.filter((item) => item.key !== key))
  const change = (key: string, patch: Partial<DraftItem>) => setItems((now) => now.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  return (
    <QuantityList
      formId="f" headingRef={null} items={items} pricing={pricing} people={people} personNames={{ ravi: 'Ravi', meera: 'Meera' }}
      garments={garments} activePersonId={active} errors={errors} focusKey={null} onActivePerson={setActive}
      onQty={(garmentTypeId, key, qty) => (key === null ? add(garmentTypeId, qty) : qty < 1 ? remove(key) : change(key, { qty }))}
      onAddOther={() => add(null, 1)} onChange={change} onRemove={remove}
    />
  )
}
const row = (name: string) => within(screen.getByRole('group', { name }))
const qty = (name: string) => row(name).getByRole('textbox', { name: 'Quantity' })

it('starts every garment at 0, and opens its rate and note once it is ordered', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  expect(qty('Shirt')).toHaveValue('0')
  expect(row('Shirt').getByRole('button', { name: 'Decrease quantity' })).toBeDisabled()
  expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()

  await user.click(row('Shirt').getByRole('button', { name: 'Increase quantity' }))
  expect(qty('Shirt')).toHaveValue('1')
  expect(row('Shirt').getByRole('textbox', { name: 'Rate (optional)' })).toBeVisible()
  expect(row('Shirt').getByRole('textbox', { name: 'Note (optional)' })).toBeVisible()

  await user.click(row('Shirt').getByRole('button', { name: 'Decrease quantity' }))
  expect(qty('Shirt')).toHaveValue('0')
  expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()
})

it('takes a typed quantity from 0, two digits included, without losing the focus', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.clear(qty('Shirt'))
  await user.type(qty('Shirt'), '12')
  expect(qty('Shirt')).toHaveValue('12')
  expect(qty('Shirt')).toHaveFocus()
})

it('has no rate when the shop prices one total per order', () => {
  render(<Harness start={[line()]} pricing="total" />)
  expect(row('Shirt').queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()
  expect(row('Shirt').getByRole('textbox', { name: 'Note (optional)' })).toBeVisible()
})

it('keeps the lines of other family members in sight', async () => {
  const user = userEvent.setup()
  render(<Harness start={[line()]} people={[ravi, meera]} />)
  await user.click(screen.getByRole('button', { name: 'Meera' }))
  expect(qty('Shirt for Meera')).toHaveValue('0')
  expect(screen.getByRole('list', { name: 'Also on this order' })).toHaveTextContent('Shirt ×2 · Ravi')
})

it('shows a garment that was archived after the order was booked', () => {
  render(<Harness start={[line({ garmentTypeId: 'safari', itemName: 'Safari', qty: 1 })]} />)
  expect(qty('Safari')).toHaveValue('1')
})

it('adds and removes an Other line, and says when nothing is ordered', async () => {
  const user = userEvent.setup()
  render(<Harness errors={{ items: 'Add at least one garment' }} />)
  expect(screen.getByRole('alert')).toHaveTextContent('Add at least one garment')
  await user.click(screen.getByRole('button', { name: 'Other' }))
  await user.type(screen.getByRole('textbox', { name: 'Item name' }), 'Alteration')
  await user.click(screen.getByRole('button', { name: 'Remove Alteration' }))
  expect(screen.queryByRole('textbox', { name: 'Item name' })).not.toBeInTheDocument()
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test -- tests/components/quantity-list.test.tsx`
Expected: FAIL, cannot resolve `quantity-list`.

- [ ] **Step 3: Move the shared inputs to `item-fields.tsx`**

```tsx
'use client'

import { MinusIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { MoneyInput } from '@/components/money-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toAsciiDigits } from '@/lib/digits'
import { formatRupees } from '@/lib/money'
import type { DraftItem } from '@/lib/order-draft'
import { MAX_ITEM_NOTE, MAX_QTY } from '@/lib/order-schema'
import { cn } from '@/lib/utils'

/* The inputs of one line on an order, the same in both flows. */

type FieldProps = { formId: string; item: DraftItem; onChange: (patch: Partial<DraftItem>) => void }

/** What an "Other" line is called. */
export function OtherNameField({ formId, item, autoFocus, error, onChange }: FieldProps & { autoFocus: boolean; error?: string }) {
  const id = `${formId}-name-${item.key}`
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-base">
        Item name
      </Label>
      <Input
        id={id}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="next"
        maxLength={80}
        placeholder="e.g. Alteration, Fabric"
        value={item.itemName}
        onChange={(event) => onChange({ itemName: event.target.value })}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="text-lg"
      />
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export function RateField({ formId, item, error, onChange }: FieldProps & { error?: string }) {
  return (
    <MoneyInput
      id={`${formId}-rate-${item.key}`}
      label="Rate (optional)"
      enterKeyHint="done"
      className="min-w-0 flex-1"
      valuePaise={item.ratePaise}
      onChange={(ratePaise) => onChange({ ratePaise })}
      error={error}
    />
  )
}

/** "2 × ₹800 = ₹1,600", once there is something to multiply. */
export function RateTotal({ item }: { item: DraftItem }) {
  if (item.qty < 2 || item.ratePaise === null) return null
  return (
    <p className="px-1 text-sm text-muted-foreground tabular-nums">
      {`${item.qty} × ${formatRupees(item.ratePaise)} = ${formatRupees(item.qty * item.ratePaise)}`}
    </p>
  )
}

export function NoteField({ formId, item, onChange }: FieldProps) {
  const id = `${formId}-note-${item.key}`
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-base">
        Note (optional)
      </Label>
      <Input
        id={id}
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="done"
        maxLength={MAX_ITEM_NOTE}
        placeholder="e.g. collar tight, loose fit"
        value={item.notes}
        onChange={(event) => onChange({ notes: event.target.value })}
        className="text-lg"
      />
    </div>
  )
}

type QtyProps = { id: string; value: number; min?: number; hideLabel?: boolean; onChange: (qty: number) => void }

/** − 1 + : tap to change by one, or type a number (for a dozen uniforms). */
export function QtyStepper({ id, value, min = 1, hideLabel = false, onChange }: QtyProps) {
  const [text, setText] = useState(String(value))
  const [shown, setShown] = useState(value)

  // The quantity changed from outside (a tap on − or +, or the garment tapped again).
  if (value !== shown) {
    setShown(value)
    setText(String(value))
  }

  const stepBy = (by: number) => onChange(Math.min(MAX_QTY, Math.max(min, value + by)))
  const buttonClass =
    'flex size-11 shrink-0 items-center justify-center text-foreground active:bg-muted disabled:text-muted-foreground/40'

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className={cn('text-base', hideLabel && 'sr-only')}>
        Quantity
      </Label>
      <div className="flex h-12 items-center overflow-hidden rounded-xl border border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <button type="button" aria-label="Decrease quantity" disabled={value <= min} onClick={() => stepBy(-1)} className={buttonClass}>
          <MinusIcon aria-hidden className="size-5" />
        </button>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={(event) => {
            const digits = toAsciiDigits(event.target.value).replace(/\D/g, '').slice(0, 2)
            setText(digits)
            const qty = Number(digits)
            if (digits !== '' && qty >= min) onChange(qty)
          }}
          onBlur={() => setText(String(value))}
          className="h-full w-10 min-w-0 bg-transparent text-center text-lg font-semibold tabular-nums outline-none"
        />
        <button type="button" aria-label="Increase quantity" disabled={value >= MAX_QTY} onClick={() => stepBy(1)} className={buttonClass}>
          <PlusIcon aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  )
}
```

In `items-step.tsx`, delete `QtyStepper`, and in `ItemLine` replace everything after the header row (the name and its Remove button) with:

```tsx
      {item.garmentTypeId === null && <OtherNameField formId={formId} item={item} autoFocus={autoFocusName} error={nameError} onChange={onChange} />}

      <div className="flex items-start gap-3">
        <QtyStepper id={`${formId}-qty-${item.key}`} value={item.qty} onChange={(qty) => onChange({ qty })} />
        {showRate && <RateField formId={formId} item={item} error={rateError} onChange={onChange} />}
      </div>
      {showRate && <RateTotal item={item} />}

      <NoteField formId={formId} item={item} onChange={onChange} />
    </div>
  )
```

Remove `nameId` and the imports it leaves unused (ESLint names them).

- [ ] **Step 4: Write `quantity-list.tsx`**

```tsx
'use client'

import { PlusIcon, Trash2Icon } from 'lucide-react'
import type { Ref } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { Button } from '@/components/ui/button'
import type { GarmentDef } from '@/lib/measurement-values'
import { itemDisplayName, type DraftItem, type FormErrors } from '@/lib/order-draft'
import type { PricingMode } from '@/lib/order-schema'
import { NoteField, OtherNameField, QtyStepper, RateField, RateTotal } from './item-fields'
import type { OrderPerson } from './items-step'

type Props = {
  formId: string
  headingRef: Ref<HTMLHeadingElement>
  items: DraftItem[]
  pricing: PricingMode
  people: OrderPerson[]
  personNames: Record<string, string>
  garments: GarmentDef[]
  activePersonId: string
  errors: FormErrors
  /** An "Other" line just added: its name field takes the focus. */
  focusKey: string | null
  onActivePerson: (personId: string) => void
  /** `key` is null while the garment is not on the order; a quantity of 0 takes it off. */
  onQty: (garmentTypeId: string, key: string | null, qty: number) => void
  onAddOther: () => void
  onChange: (key: string, patch: Partial<DraftItem>) => void
  onRemove: (key: string) => void
}

/** The Simple flow's second page starts here: how many of each garment. Nothing is ordered until it is counted. */
export function QuantityList(props: Props) {
  const { formId, headingRef, items, people, personNames, garments, activePersonId, errors, onActivePerson, onQty, onAddOther, onRemove } = props
  const mine = items.filter((item) => item.personId === activePersonId)
  const others = items.filter((item) => item.personId !== activePersonId)
  const inUse = new Set(garments.map((garment) => garment.id))
  // A garment archived since the order was booked still has its line.
  const archived = mine.filter((item) => item.garmentTypeId !== null && !inUse.has(item.garmentTypeId))
  const titled = (name: string) => (people.length > 1 ? `${name} for ${personNames[activePersonId] ?? ''}` : name)

  const garmentRow = (rowKey: string, garmentTypeId: string, name: string, item: DraftItem | null) => (
    <li key={rowKey} role="group" aria-label={titled(name)} className="grid gap-3 px-4 py-2">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-base font-semibold wrap-anywhere">{name}</p>
        <QtyStepper id={`${formId}-qty-${rowKey}`} min={0} hideLabel value={item?.qty ?? 0} onChange={(qty) => onQty(garmentTypeId, item?.key ?? null, qty)} />
      </div>
      {item && <LineDetails {...props} item={item} />}
    </li>
  )

  return (
    <div className="grid gap-3">
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">
        Quantity
      </h2>

      {people.length > 1 && (
        <div role="group" aria-label="Quantity for" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {people.map((person) => (
            <ChoiceChip key={person.id} pressed={person.id === activePersonId} onClick={() => onActivePerson(person.id)}>
              {person.name}
            </ChoiceChip>
          ))}
        </div>
      )}

      {errors.items && (
        <p id={`${formId}-items`} tabIndex={-1} role="alert" className="text-sm font-medium text-destructive">
          {errors.items}
        </p>
      )}

      <ul aria-label="Garments" className="divide-y rounded-xl border bg-card">
        {garments.flatMap((garment) => {
          const lines = mine.filter((item) => item.garmentTypeId === garment.id)
          // The first row keeps its key from 0 to 1, so a typed quantity keeps the focus.
          return [lines[0] ?? null, ...lines.slice(1)].map((item, index) => garmentRow(`${garment.id}-${index}`, garment.id, garment.name, item))
        })}
        {archived.map((item) => garmentRow(item.key, item.garmentTypeId!, itemDisplayName(item, garments), item))}
        {mine
          .filter((item) => item.garmentTypeId === null)
          .map((item) => {
            const title = titled(itemDisplayName(item, garments))
            return (
              <li key={item.key} role="group" aria-label={title} className="grid gap-3 px-4 py-3">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <OtherNameField
                      formId={formId}
                      item={item}
                      autoFocus={item.key === props.focusKey}
                      error={errors[`items.${items.indexOf(item)}.itemName`]}
                      onChange={(patch) => props.onChange(item.key, patch)}
                    />
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${title}`} onClick={() => onRemove(item.key)} className="size-11 text-muted-foreground">
                    <Trash2Icon aria-hidden />
                  </Button>
                </div>
                <QtyStepper id={`${formId}-qty-${item.key}`} value={item.qty} onChange={(qty) => props.onChange(item.key, { qty })} />
                <LineDetails {...props} item={item} />
              </li>
            )
          })}
      </ul>

      <Button type="button" variant="outline" size="lg" onClick={onAddOther} className="border-dashed">
        <PlusIcon aria-hidden />
        Other
      </Button>

      {others.length > 0 && (
        <div className="grid gap-1 px-1 text-sm text-muted-foreground">
          <p className="font-medium">Also on this order</p>
          <ul aria-label="Also on this order">
            {others.map((item) => (
              <li key={item.key}>{`${itemDisplayName(item, garments)} ×${item.qty} · ${personNames[item.personId] ?? ''}`}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The rate (when each item has one) and the note of a line on the order. */
function LineDetails({ formId, items, item, pricing, errors, onChange }: Props & { item: DraftItem }) {
  const change = (patch: Partial<DraftItem>) => onChange(item.key, patch)
  return (
    <div className="grid gap-3 pb-1">
      {pricing === 'item' && <RateField formId={formId} item={item} error={errors[`items.${items.indexOf(item)}.ratePaise`]} onChange={change} />}
      {pricing === 'item' && <RateTotal item={item} />}
      <NoteField formId={formId} item={item} onChange={change} />
    </div>
  )
}
```

- [ ] **Step 5: Run the tests**

Run: `npm test -- tests/components && npm run typecheck && npm run lint`
Expected: PASS, `order-form.test.tsx` unchanged.

- [ ] **Step 6: Commit**

```bash
git add src tests && git commit -m "Simple order flow: the quantity list"
```

---

### Task 7: The order form in two flows

**Files:**
- Modify: `src/components/order-form/order-form.tsx`, `src/app/(app)/orders/new/page.tsx`, `src/app/(app)/orders/[orderId]/edit/page.tsx`
- Test: `tests/components/simple-order-form.test.tsx` (new)

**Interfaces:**
- Consumes: everything from Tasks 2–6.
- Produces: `OrderFormProps.flow?: OrderFlow` (default `'detailed'`) and `OrderFormProps.onSheet?: string[]` (who is on the saved sheet, when editing).

- [ ] **Step 1: Write the failing test**

Create `tests/components/simple-order-form.test.tsx`:

```tsx
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { OrderForm, type OrderFormProps } from '@/components/order-form/order-form'
import type { FieldDef } from '@/lib/measurement-values'
import { emptyDraft, groupKey, saveDraft } from '@/lib/order-draft'

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const actions = vi.hoisted(() => ({ createOrderAction: vi.fn(), updateOrderAction: vi.fn() }))
vi.mock('@/app/(app)/orders/actions', () => actions)

const ACCOUNT = 'a0000000-0000-4000-8000-000000000001'
const RAVI = 'b0000000-0000-4000-8000-000000000001'
const MEERA = 'b0000000-0000-4000-8000-000000000002'
const SHIRT = 'c0000000-0000-4000-8000-000000000001'
const KURTA = 'c0000000-0000-4000-8000-000000000002'
const CHEST = 'd0000000-0000-4000-8000-000000000001'
const SHOULDER = 'd0000000-0000-4000-8000-000000000002'
const LENGTH = 'd0000000-0000-4000-8000-000000000003'
const ORDER = 'f0000000-0000-4000-8000-000000000001'
const ITEM = 'f0000000-0000-4000-8000-000000000002'
const inches = (v: number) => ({ v, loose: false })
const field = (id: string, label: string): FieldDef => ({ id, label, type: 'number', choices: null })

const props: OrderFormProps = {
  mode: 'new', flow: 'simple', accountId: ACCOUNT,
  people: [{ id: RAVI, name: 'Ravi' }], personNames: { [RAVI]: 'Ravi', [MEERA]: 'Meera' },
  garments: [
    { id: SHIRT, name: 'Shirt', fields: [field(CHEST, 'Chest'), field(SHOULDER, 'Shoulder')] },
    { id: KURTA, name: 'Kurta', fields: [field(LENGTH, 'Length')] },
  ],
  baselines: { [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) } },
  initialPersonId: RAVI, today: '2027-01-02', tailors: [],
}
const family = { people: [{ id: RAVI, name: 'Ravi' }, { id: MEERA, name: 'Meera' }] }

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

const press = (user: UserEvent, name: string) => user.click(screen.getByRole('button', { name }))
const box = (name: string) => screen.getByRole('textbox', { name })
const addOne = (user: UserEvent, garment: string) =>
  user.click(within(screen.getByRole('group', { name: garment })).getByRole('button', { name: 'Increase quantity' }))

it('books a kurta with the shirt measurements in two pages', async () => {
  actions.createOrderAction.mockResolvedValue({ ok: true, data: { orderId: ORDER, slipNo: 1800 } })
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  expect(within(screen.getByRole('navigation', { name: 'Order steps' })).getAllByRole('listitem').map((step) => step.textContent)).toEqual([
    '1 Measurements', '2 Quantity & payment',
  ])
  expect(box('Chest')).toHaveValue('33.5')
  await user.type(box('Kurta'), '39.5')
  await press(user, 'Next')

  await addOne(user, 'Kurta')
  await press(user, '+7 days')
  await press(user, 'Save order')

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/orders/${ORDER}`))
  expect(actions.createOrderAction).toHaveBeenCalledWith(
    expect.objectContaining({
      items: [expect.objectContaining({ garmentTypeId: KURTA, qty: 1, values: { [LENGTH]: inches(39.5) } })],
      sheet: [{ personId: RAVI, garments: [
        { garmentTypeId: SHIRT, values: { [CHEST]: inches(33.5) } },
        { garmentTypeId: KURTA, values: { [LENGTH]: inches(39.5) } },
      ] }],
    }),
  )
})

it('does not save an order with nothing counted, and takes the focus to the reason', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await press(user, 'Next')
  await press(user, '+7 days')
  await press(user, 'Save order')
  expect(screen.getByRole('alert')).toHaveTextContent('Add at least one garment')
  expect(screen.getByRole('alert')).toHaveFocus()
  expect(actions.createOrderAction).not.toHaveBeenCalled()
})

it('keeps the quantities, rates and notes when going back to the measurements', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await press(user, 'Next')
  await addOne(user, 'Kurta')
  await user.type(box('Rate (optional)'), '950')
  await user.type(box('Note (optional)'), 'Loose fit')
  await press(user, 'Back to Measurements')
  await user.type(box('Shoulder'), '18')
  await press(user, 'Next')
  expect(box('Rate (optional)')).toHaveValue('950')
  expect(box('Note (optional)')).toHaveValue('Loose fit')
})

it('stops at a number it cannot read, on the sheet of the person it belongs to', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} {...family} />)
  await press(user, 'Meera')
  await user.type(box('Kurta'), '39.3')
  await press(user, 'Ravi')
  await press(user, 'Next')
  expect(screen.getByRole('button', { name: 'Meera' })).toHaveAttribute('aria-pressed', 'true')
  expect(box('Kurta')).toHaveFocus()
  expect(screen.getByText('Use a number like 39, 39.25, 39.5 or 39.75')).toBeInTheDocument()
})

it('brings back a draft with only measurements typed', () => {
  saveDraft(ACCOUNT, { ...emptyDraft(ACCOUNT, 'item', 'simple'), measureTexts: { [groupKey(RAVI, KURTA)]: { [LENGTH]: '39.5' } } })
  render(<OrderForm {...props} />)
  expect(screen.getByText('Continuing your unsaved order')).toBeInTheDocument()
  expect(box('Kurta')).toHaveValue('39.5')
})

it('opens a draft typed in the detailed flow on the measurements, with its items kept', async () => {
  const user = userEvent.setup()
  saveDraft(ACCOUNT, {
    ...emptyDraft(ACCOUNT), step: 3,
    items: [{ key: 'k1', personId: RAVI, garmentTypeId: KURTA, itemName: 'Kurta', qty: 2, ratePaise: 95000, notes: '' }],
  })
  render(<OrderForm {...props} />)
  expect(box('Chest')).toBeVisible()
  await press(user, 'Next')
  expect(within(screen.getByRole('group', { name: 'Kurta' })).getByRole('textbox', { name: 'Quantity' })).toHaveValue('2')
})

it('edits an order with everyone on its sheet kept', async () => {
  actions.updateOrderAction.mockReturnValue(new Promise(() => {}))
  const user = userEvent.setup()
  render(
    <OrderForm
      {...props} {...family} mode="edit" onSheet={[RAVI, MEERA]}
      baselines={{ [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) }, [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) } }}
      order={{
        orderId: ORDER, slipNo: 1800, bookingDate: '2027-01-02', deliveryDate: '2027-01-09', adjustmentPaise: 0, fixedTotalPaise: null,
        tailorId: null, tailorName: null, notes: '', paidPaise: 0,
        items: [{ id: ITEM, personId: RAVI, garmentTypeId: SHIRT, itemName: 'Shirt', qty: 1, ratePaise: null, notes: '' }],
      }}
    />,
  )
  await press(user, 'Next')
  await press(user, 'Save changes')
  const [, sent] = actions.updateOrderAction.mock.calls[0]
  expect(sent.sheet.map((person: { personId: string }) => person.personId)).toEqual([RAVI, MEERA])
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test -- tests/components/simple-order-form.test.tsx`
Expected: FAIL, the form shows the Items step.

- [ ] **Step 3: Wire `order-form.tsx`**

1. Imports: add `itemsStepErrors` (already there), `matchFlow`, `sheetGroups` from `order-draft`; `type OrderFlow` from `order-schema`; `QuantityList` and `SheetStep` from their files.
2. `OrderFormProps`, after `pricing`:

```ts
  /** How the order is typed. A new order follows the shop's setting; an edit follows the order itself. */
  flow?: OrderFlow
  /** Editing a Simple order: who is on the sheet saved with it. */
  onSheet?: string[]
```

3. Replace `STEP_NAMES`:

```ts
/** The Simple flow has no step 1: garments are counted on the last page. */
const STEP_NAMES: Record<OrderFlow, Record<OrderStep, string>> = {
  detailed: { 1: 'Items', 2: 'Measurements', 3: 'Dates & payment' },
  simple: { 1: 'Items', 2: 'Measurements', 3: 'Quantity & payment' },
}
```

4. `startingDraft` takes a third parameter `flow: OrderFlow`. Use `emptyDraft(accountId, pricing, flow)` in both places, and `{ ...matchFlow(draft, flow), tailorId: listed(draft.tailorId) }` in the restored draft.
5. Replace `normalizeErrors`' regular expression and `stepOfError`:

```ts
/** Errors from the schema name values as "items.0.values.<field>" or "sheet.0.garments.1.values.<field>"; the pages know them by field. */
function normalizeErrors(errors: Record<string, string>): FormErrors {
  return Object.fromEntries(
    Object.entries(errors).map(([key, message]) => [key.replace(/^(?:items\.\d+|sheet\.\d+\.garments\.\d+)\.values\./, 'values.'), message]),
  )
}

function stepOfError(key: string, flow: OrderFlow): OrderStep {
  if (key.startsWith('values.')) return 2
  if (key === 'items' || key.startsWith('items.')) return flow === 'simple' ? 3 : 1
  return 3
}
```

6. In `OrderFormBody`, after `pricing`:

```ts
  const flow = props.flow ?? 'detailed'
  const simple = flow === 'simple'
```

Call `startingDraft(props, pricing, flow)`, and `emptyDraft(accountId, pricing, flow)` in `startFresh`.

7. Replace the `groups` and `steps` lines:

```ts
  // Someone with a line may have been archived since: they still need a chip, and their sheet.
  const sheetPeople = [...people]
  for (const { personId } of draft.items) {
    if (!sheetPeople.some((person) => person.id === personId)) sheetPeople.push({ id: personId, name: personNames[personId] ?? '' })
  }
  const groups = simple ? sheetPeople.flatMap((person) => sheetGroups(person.id, garments)) : measureGroups(draft.items, garments)
  const steps: OrderStep[] = simple ? [2, 3] : groups.length > 0 ? [1, 2, 3] : [1, 3]
```

8. After `removeItem`:

```ts
  /** The Simple flow's − 0 +: counting a garment puts it on the order, and 0 takes it off. */
  function changeQty(garmentTypeId: string, key: string | null, qty: number) {
    if (key !== null) return qty < 1 ? removeItem(key) : changeItem(key, { qty })
    if (qty < 1) return
    clearItemErrors()
    const itemName = garments.find((garment) => garment.id === garmentTypeId)?.name ?? ''
    const item: DraftItem = { key: newClientRef(), personId: activePersonId, garmentTypeId, itemName, qty, ratePaise: null, notes: '' }
    setDraft((current) => ({ ...current, items: [...current.items, item] }))
  }
```

`changeItem` clears only its own line's errors, so a shown "Add at least one garment" is cleared by `clearItemErrors()` here.

9. In `inputIdFor`, add ``items: `${formId}-items`,`` to `inputs`. The Detailed flow has no element with that id, so nothing changes there.
10. In `next()`, inside `if (invalid)`, add `if (simple) setActivePersonId(group.personId)`.
11. In `showFailure`, use `stepOfError(key, flow)` in the `map` (write it as `.map((key) => stepOfError(key, flow))`), and after the `for` loop inside `if (target === 2)`:

```ts
      if (simple) {
        const owner = groups.find((group) => group.garment.fields.some((field) => fieldIds.includes(field.id) && textsOf(group)[field.id]?.trim()))
        if (owner) setActivePersonId(owner.personId)
      }
```

12. In `save()`:

```ts
    const found = { ...(simple ? itemsStepErrors(draft) : {}), ...paymentStepErrors(draft, today, pricing) }
```

and pass two more values to `buildOrderInput`:

```ts
      selectable: people.map((person) => person.id),
      onSheet: props.onSheet,
```

13. Screen: `<StepHeader flow={flow} steps={steps} step={step} />`; the Back label uses `STEP_NAMES[flow][previous]`. Show step 2 by flow:

```tsx
        {step === 2 && simple && (
          <SheetStep
            formId={formId}
            headingRef={headingRef}
            people={sheetPeople}
            activePersonId={activePersonId}
            groups={groups.filter((group) => group.personId === activePersonId)}
            textsOf={textsOf}
            showInvalid={measureTried}
            fieldErrors={measureErrors}
            onActivePerson={setActivePersonId}
            onChange={changeMeasure}
          />
        )}
```

Change the existing `step === 2 &&` to `step === 2 && !simple &&`. Wrap step 3:

```tsx
        {step === 3 && (
          <div className="grid gap-6">
            {simple && (
              <QuantityList
                formId={formId}
                headingRef={headingRef}
                items={draft.items}
                pricing={pricing}
                people={sheetPeople}
                personNames={personNames}
                garments={garments}
                activePersonId={activePersonId}
                errors={errors}
                focusKey={focusKey}
                onActivePerson={setActivePersonId}
                onQty={changeQty}
                onAddOther={() => addItem(null)}
                onChange={changeItem}
                onRemove={removeItem}
              />
            )}
            {/* the existing <PaymentStep …/>, with headingRef={simple ? null : headingRef} */}
          </div>
        )}
```

14. Replace `StepHeader`:

```tsx
function StepHeader({ flow, steps, step }: { flow: OrderFlow; steps: OrderStep[]; step: OrderStep }) {
  const shown: readonly OrderStep[] = flow === 'simple' ? [2, 3] : [1, 2, 3]
  return (
    <nav aria-label="Order steps" className="border-b px-4 pt-2 pb-2.5">
      <ol className={cn('grid gap-2', flow === 'simple' ? 'grid-cols-2' : 'grid-cols-3')}>
        {shown.map((n, index) => {
          const used = steps.includes(n)
          return (
            <li
              key={n}
              aria-current={n === step ? 'step' : undefined}
              className={cn('grid content-start gap-1.5 text-sm leading-tight', !used && 'opacity-40')}
            >
              <span aria-hidden className={cn('h-1 rounded-full', used && n <= step ? 'bg-primary' : 'bg-muted')} />
              <span className={n === step ? 'font-semibold' : 'text-muted-foreground'}>
                <span className="tabular-nums">{index + 1}</span> {STEP_NAMES[flow][n]}
              </span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
```

Update the `OrderForm` doc comment to name both flows.

- [ ] **Step 4: Wire the pages**

`src/app/(app)/orders/new/page.tsx`: load `getOrderFlow(db)` in the `Promise.all` as `flow`, pass `flow={flow}`, and make the key `` `${accountId}:${initialPersonId}:${pricing}:${flow}` ``.

`src/app/(app)/orders/[orderId]/edit/page.tsx`: import `sheetBaselines`, and pass:

```tsx
        baselines={order.sheet ? sheetBaselines(order.sheet, current, garments) : { ...current, ...saved }}
        // An order is edited the way it was made, whatever the shop setting is now.
        flow={order.sheet ? 'simple' : 'detailed'}
        onSheet={order.sheet?.map((person) => person.personId)}
```

- [ ] **Step 5: Run the tests**

Run: `npm test && npm run typecheck && npm run lint`
Expected: PASS, `order-form.test.tsx` unchanged.

- [ ] **Step 6: Commit**

```bash
git add src tests && git commit -m "Simple order flow: two pages in the order form"
```

---

### Task 8: The sheet on the order page and the slip

**Files:**
- Create: `src/app/(app)/orders/[orderId]/sheet-section.tsx`
- Modify: `src/app/(app)/orders/[orderId]/page.tsx`, `slip/slip-content.ts`, `slip/slip-view.tsx`, `slip/roll-slip.tsx`
- Test: `tests/components/sheet-print.test.tsx` (new)

**Interfaces:**
- Consumes: `OrderDetail.sheet`, `sheetParts`, `sheetLines`, `SheetPerson`, `ShownField`, `SheetParts`.
- Produces, in `slip-content.ts`: `type PrintedSheet = SheetParts & { personId: string; personName: string; ordered: string; notes: string[]; lines: string[] }`, `printedSheets(order): PrintedSheet[]`, `hasMeasurements(order): boolean`. In `sheet-section.tsx`: `SheetSection({ sheet }: { sheet: SheetPerson[] })`.

- [ ] **Step 1: Write the failing test**

Create `tests/components/sheet-print.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SheetSection } from '@/app/(app)/orders/[orderId]/sheet-section'
import { SlipView } from '@/app/(app)/orders/[orderId]/slip/slip-view'
import type { SheetPerson } from '@/lib/measurement-sheet'
import type { OrderDetail, OrderItemDetail } from '@/server/orders'
import type { SlipSettings } from '@/server/settings'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/share-slip', () => ({ shareSlip: vi.fn() }))

const field = (id: string, label: string, v: number) => ({ id, label, type: 'number' as const, value: { v, loose: false } })
const shirt = { garmentTypeId: 'shirt', garment: 'Shirt', fields: [field('l', 'Length', 29.5), field('c', 'Chest', 33.5)] }
const kurta = { garmentTypeId: 'kurta', garment: 'Kurta', fields: [field('k', 'Length', 39.5)] }
const ravi: SheetPerson = { personId: 'p1', personName: 'Ravi', garments: [shirt, kurta] }
const meera: SheetPerson = { personId: 'p2', personName: 'Meera', garments: [{ ...shirt, fields: [field('l', 'Length', 25), field('c', 'Chest', 30)] }] }

const item = (over: Partial<OrderItemDetail> = {}): OrderItemDetail => ({
  id: 'i1', personId: 'p1', personName: 'Ravi', garmentTypeId: 'kurta', name: 'Kurta', qty: 2, ratePaise: 0, notes: 'Loose fit', deliveredAt: null,
  snapshot: { garment: 'Kurta', fields: kurta.fields }, ...over,
})
const order = (over: Partial<OrderDetail> = {}): OrderDetail => ({
  orderId: 'o1', slipNo: 1800, status: 'booked', accountId: 'a1', mobile: '9825012345', bookingDate: '2027-01-02', deliveryDate: '2027-01-09',
  adjustmentPaise: 0, fixedTotalPaise: null, tailorId: null, tailorName: null, notes: '', updatedAt: '2027-01-02T06:30:00Z',
  itemsPaise: 0, totalPaise: 0, paidPaise: 0, balancePaise: 0, items: [item()], payments: [], sheet: [ravi, meera], ...over,
})
const shop = (paper: SlipSettings['paper']): SlipSettings => ({
  name: 'Umiya', address: '', phone: '', logo: null, printEnabled: true, shareEnabled: false, paper, textSize: 'large',
})

describe.each(['a5', '80mm', '58mm'] as const)('the slip of a Simple order on %s', (paper) => {
  it('prints what is ordered and then the whole sheet once, for the people ordering', async () => {
    const user = userEvent.setup()
    render(<SlipView order={order()} shop={shop(paper)} />)
    await user.click(screen.getByRole('button', { name: 'Measurements' }))
    const sheet = screen.getByRole('region', { name: 'Measurement sheet' })
    expect(sheet).toHaveTextContent('Kurta ×2')
    expect(sheet).toHaveTextContent('Kurta: Loose fit')
    expect(sheet).toHaveTextContent('Chest33.5')
    expect(sheet.textContent?.match(/39\.5/g)).toHaveLength(1)
    // Meera was only measured: nothing of hers is being stitched.
    expect(sheet).not.toHaveTextContent('Chest30')
  })

  it('puts the sheet under the items of the bill when asked', async () => {
    const user = userEvent.setup()
    render(<SlipView order={order()} shop={shop(paper)} />)
    const bill = screen.getByRole('region', { name: 'Slip' })
    expect(bill).not.toHaveTextContent('Chest 33.5')
    await user.click(screen.getByRole('checkbox', { name: 'Include measurements' }))
    expect(bill).toHaveTextContent('Shirt: Length 29.5 · Chest 33.5')
    expect(bill.textContent?.match(/39\.5/g)).toHaveLength(1)
  })
})

it('offers no measurements when the sheet has none for the people ordering', () => {
  render(<SlipView order={order({ sheet: [{ ...ravi, garments: [] }, meera] })} shop={shop('a5')} />)
  expect(screen.queryByRole('button', { name: 'Measurements' })).not.toBeInTheDocument()
})

it('shows the sheet of everyone measured on the order page', () => {
  render(<SheetSection sheet={[ravi, meera]} />)
  expect(screen.getByRole('group', { name: 'Ravi' })).toHaveTextContent('Chest33.5')
  expect(screen.getByRole('group', { name: 'Ravi' })).toHaveTextContent('Kurta39.5')
  expect(screen.getByRole('group', { name: 'Meera' })).toHaveTextContent('Chest30')
})

it('says so when nothing was measured', () => {
  render(<SheetSection sheet={[]} />)
  expect(screen.getByText('No measurements on this order')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test -- tests/components/sheet-print.test.tsx`
Expected: FAIL, cannot resolve `sheet-section`.

- [ ] **Step 3: Implement the shared content**

`slip/slip-content.ts`: import `sheetLines, sheetParts, type SheetParts, type ShownField` from `@/lib/measurement-sheet`, change `MeasuredPiece`'s `fields` to `ShownField[]`, and append:

```ts
export type PrintedSheet = SheetParts & {
  personId: string
  personName: string
  /** "Shirt ×2, Kurta ×1" */
  ordered: string
  /** "Kurta: Loose fit" */
  notes: string[]
  /** The sheet as text, for the bill. */
  lines: string[]
}

/** The sheets of a Simple order: of everyone with a garment on it. Who was only measured has nothing to stitch. */
export function printedSheets(order: OrderDetail): PrintedSheet[] {
  return (order.sheet ?? []).flatMap((person) => {
    const items = order.items.filter((item) => item.personId === person.personId && item.garmentTypeId !== null)
    if (items.length === 0) return []
    return [
      {
        ...sheetParts(person.garments),
        personId: person.personId,
        personName: person.personName,
        ordered: items.map((item) => `${item.name} ×${item.qty}`).join(', '),
        notes: items.flatMap((item) => (item.notes ? [`${item.name}: ${item.notes}`] : [])),
        lines: sheetLines(person.garments),
      },
    ]
  })
}

/** Whether there is anything to print on a measurement sheet. */
export function hasMeasurements(order: OrderDetail): boolean {
  if (order.sheet) return printedSheets(order).some((sheet) => sheet.lines.length > 0)
  return order.items.some((item) => measurementsOf(item) !== '')
}
```

- [ ] **Step 4: Implement the A5 slip**

In `slip/slip-view.tsx`, import `hasMeasurements as orderHasMeasurements`, `printedSheets`, and `type ShownField`.

1. `const hasMeasurements = orderHasMeasurements(order)`.
2. In `SlipPaper`, a Simple order has no line under each item:

```tsx
            const measurements = withMeasurements && !order.sheet ? measurementsOf(item) : ''
```

and directly after `</table>`:

```tsx
      {withMeasurements && order.sheet && (
        <div className="grid gap-1 text-sm">
          {printedSheets(order).map((sheet) => (
            <div key={sheet.personId}>
              {severalPeople && <p className="font-semibold wrap-anywhere">{sheet.personName}</p>}
              {sheet.lines.map((line) => (
                <p key={line} className="wrap-anywhere">{line}</p>
              ))}
            </div>
          ))}
        </div>
      )}
```

3. In `MeasurementSheet`, before the `pieces.map`:

```tsx
      {printedSheets(order).map((sheet) => (
        <div key={sheet.personId} className="grid gap-3 border-b border-black/20 pb-3 last:border-b-0">
          <div>
            {names.length > 1 && <p className="text-lg font-bold wrap-anywhere">{sheet.personName}</p>}
            <p className="text-lg font-bold wrap-anywhere tabular-nums">{sheet.ordered}</p>
            {sheet.notes.map((note) => (
              <p key={note} className="text-sm wrap-anywhere">{note}</p>
            ))}
          </div>
          {sheet.blocks.map((block) => (
            <div key={block.id} className="grid gap-1.5 break-inside-avoid">
              <p className="font-bold wrap-anywhere">{block.title}</p>
              <FieldGrid fields={block.fields} />
            </div>
          ))}
          {sheet.singles.length > 0 && (
            <div className="break-inside-avoid border-t border-black/20 pt-2">
              <FieldGrid fields={sheet.singles} />
            </div>
          )}
        </div>
      ))}
```

and make the pieces Detailed-only: `const pieces = order.sheet ? [] : measuredPieces(order)`.

4. Replace the `<dl>` inside `pieces.map` with `<FieldGrid fields={fields} />`, and add:

```tsx
function FieldGrid({ fields }: { fields: ShownField[] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-2.5">
      {fields.map((field) => (
        <div key={field.id} className="min-w-0">
          <dt className="text-xs wrap-anywhere">{field.label}</dt>
          <dd className="text-xl font-bold wrap-anywhere tabular-nums">{field.shown}</dd>
        </div>
      ))}
    </dl>
  )
}
```

- [ ] **Step 5: Implement the roll slip**

In `slip/roll-slip.tsx`, import `printedSheets` and `type ShownField`.

1. `RollBill`: `measurements={withMeasurements && !order.sheet ? measurementsOf(item) : ''}`, and directly after the items `</ul>`:

```tsx
      {withMeasurements && order.sheet && (
        <div className="grid gap-1 border-b border-black pb-2">
          {printedSheets(order).map((sheet) => (
            <div key={sheet.personId}>
              {names.length > 1 && <p className="font-bold wrap-anywhere">{sheet.personName}</p>}
              {sheet.lines.map((line) => (
                <p key={line} className="wrap-anywhere">{line}</p>
              ))}
            </div>
          ))}
        </div>
      )}
```

2. Extract the `<dl>` of `RollMeasurements` unchanged into:

```tsx
function RollFields({ fields, paper, textSize }: { fields: ShownField[]; paper: RollPaper; textSize: SlipTextSize }) {
  const text = ROLL_TEXT[textSize]
  const twoInARow = valuesPerRow(paper, textSize) === 2
  return (
    <dl className={cn('grid gap-x-3 gap-y-1.5', twoInARow ? 'grid-cols-2' : 'grid-cols-1')}>
      {fields.map((field) => (
        <div
          key={field.id}
          className={cn(
            'min-w-0',
            !twoInARow && 'flex flex-wrap items-baseline justify-between gap-x-3',
            twoInARow && takesWholeRow(paper, field.shown) && 'col-span-full',
          )}
        >
          <dt className="wrap-anywhere" style={pt(text.label)}>
            {field.label}
          </dt>
          <dd className={cn('leading-tight font-bold wrap-anywhere tabular-nums', !twoInARow && 'ml-auto text-right')} style={pt(text.value)}>
            {field.shown}
          </dd>
        </div>
      ))}
    </dl>
  )
}
```

and use `<RollFields fields={fields} paper={paper} textSize={textSize} />` in its place. Remove the now unused `twoInARow` from `RollMeasurements`.

3. In `RollMeasurements`, map `(order.sheet ? [] : measuredPieces(order))`, and before it:

```tsx
      {printedSheets(order).map((sheet) => (
        <div key={sheet.personId} className="grid gap-2 border-b border-black pb-2 last:border-b-0">
          <div>
            {names.length > 1 && (
              <p className="font-bold wrap-anywhere" style={pt(text.title)}>
                {sheet.personName}
              </p>
            )}
            <p className="font-bold wrap-anywhere tabular-nums" style={pt(text.title)}>
              {sheet.ordered}
            </p>
            {sheet.notes.map((note) => (
              <p key={note} className="wrap-anywhere">{note}</p>
            ))}
          </div>
          {sheet.blocks.map((block) => (
            <div key={block.id} className="grid gap-1 break-inside-avoid border-t border-black pt-1.5">
              <p className="font-bold wrap-anywhere">{block.title}</p>
              <RollFields fields={block.fields} paper={paper} textSize={textSize} />
            </div>
          ))}
          {sheet.singles.length > 0 && (
            <div className="break-inside-avoid border-t border-black pt-1.5">
              <RollFields fields={sheet.singles} paper={paper} textSize={textSize} />
            </div>
          )}
        </div>
      ))}
```

- [ ] **Step 6: Implement the order page**

Create `src/app/(app)/orders/[orderId]/sheet-section.tsx`:

```tsx
import { sheetParts, type SheetPerson, type ShownField } from '@/lib/measurement-sheet'

/** The measurements of a Simple order: everyone's whole sheet, once, in place of measurements on each piece. */
export function SheetSection({ sheet }: { sheet: SheetPerson[] }) {
  const measured = sheet.map((person) => ({ ...person, ...sheetParts(person.garments) })).filter(({ blocks, singles }) => blocks.length + singles.length > 0)

  return (
    <section aria-label="Measurements" className="grid gap-2">
      <h2 className="px-1 text-base font-semibold">Measurements</h2>
      {measured.length === 0 && <p className="px-1 text-sm text-muted-foreground">No measurements on this order</p>}
      {measured.map((person) => (
        <div key={person.personId} role="group" aria-label={person.personName} className="grid gap-4 rounded-xl border bg-card px-4 py-3">
          {sheet.length > 1 && <p className="text-lg font-semibold wrap-anywhere">{person.personName}</p>}
          {person.blocks.map((block) => (
            <div key={block.id} className="grid gap-2">
              <h3 className="font-semibold">{block.title}</h3>
              <Fields fields={block.fields} />
            </div>
          ))}
          {person.singles.length > 0 && <Fields fields={person.singles} />}
        </div>
      ))}
    </section>
  )
}

function Fields({ fields }: { fields: ShownField[] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-4 gap-y-3">
      {fields.map((field) => (
        <div key={field.id} className="min-w-0">
          <dt className="text-sm wrap-anywhere text-muted-foreground">{field.label}</dt>
          <dd className="text-xl font-semibold wrap-anywhere tabular-nums">{field.shown}</dd>
        </div>
      ))}
    </dl>
  )
}
```

In `page.tsx`: import it, add `{order.sheet && <SheetSection sheet={order.sheet} />}` directly after the Items section, pass `ownMeasurements={!order.sheet}` to `ItemCard`, and in `ItemCard` add the prop:

```tsx
  /** False on a Simple order: the whole sheet is shown once, below the pieces. */
  ownMeasurements: boolean
```

```tsx
      {ownMeasurements && item.snapshot && hasMeasurements && <Measurements snapshot={item.snapshot} />}
      {ownMeasurements && item.garmentTypeId && !hasMeasurements && <p className="text-sm text-muted-foreground">No measurements on this piece</p>}
```

- [ ] **Step 7: Run the tests**

Run: `npm test && npm run typecheck && npm run lint`
Expected: PASS, `slip.test.tsx` unchanged apart from Task 4's fixture line.

- [ ] **Step 8: Commit**

```bash
git add src tests && git commit -m "Simple order flow: the sheet on the order page and the slip"
```

---

### Task 9: Browser tests and a look on a phone screen

**Files:**
- Create: `tests/e2e/simple-order.spec.ts`

- [ ] **Step 1: Write the browser test**

```ts
import { expect, test, type Page } from '@playwright/test'
import { createCustomer, randomCustomer } from './helpers'

/** Settings are shared by every run: each change waits until it is saved. */
async function saveSetting(page: Page, change: () => Promise<void>) {
  const saved = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/settings')
  await change()
  await saved
}

async function pickFlow(page: Page, name: 'Detailed' | 'Simple') {
  await page.goto('/settings')
  const button = page.getByRole('group', { name: 'Order flow' }).getByRole('button', { name })
  await expect(button).toBeVisible()
  if ((await button.getAttribute('aria-pressed')) !== 'true') await saveSetting(page, () => button.click())
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

async function setPrint(page: Page, on: boolean) {
  await page.goto('/settings')
  const control = page.getByRole('switch', { name: 'Print slip' })
  await expect(control).toBeVisible()
  if ((await control.isChecked()) !== on) await saveSetting(page, () => control.click())
}

test.afterEach(async ({ page }) => {
  await pickFlow(page, 'Detailed')
  await setPrint(page, false)
})

test('a kurta is booked with the shirt measurements, printed with them, and edited the same way later', async ({ page }) => {
  await setPrint(page, true)
  await pickFlow(page, 'Simple')
  const customer = randomCustomer('E2E Simple')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()

  // 1 Measurements
  const block = (name: string) => page.getByRole('region', { name, exact: true })
  await block('Shirt').getByRole('textbox', { name: 'Chest', exact: true }).fill('33.5')
  await block('Other garments').getByRole('textbox', { name: 'Kurta', exact: true }).fill('39.5')
  await page.screenshot({ path: 'test-results/simple-measurements.png', fullPage: true })
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  // 2 Quantity & payment
  const kurta = page.getByRole('group', { name: 'Kurta', exact: true })
  await kurta.getByRole('button', { name: 'Increase quantity' }).click()
  await kurta.getByRole('textbox', { name: 'Rate' }).fill('950')
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.screenshot({ path: 'test-results/simple-quantity.png', fullPage: true })
  await page.getByRole('button', { name: 'Save order' }).click()

  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Measurements', exact: true })).toContainText('33.5')
  const orderPath = new URL(page.url()).pathname

  await page.getByRole('link', { name: 'Print slip' }).click()
  await page.getByRole('button', { name: 'Measurements', exact: true }).click()
  const sheet = page.getByRole('region', { name: 'Measurement sheet' })
  await expect(sheet).toContainText('Kurta ×1')
  await expect(sheet).toContainText('33.5')
  await sheet.screenshot({ path: 'test-results/simple-sheet.png' })

  // Back on Detailed, this order still opens as it was made.
  await pickFlow(page, 'Detailed')
  await page.goto(`${orderPath}/edit`)
  await expect(block('Shirt').getByRole('textbox', { name: 'Chest', exact: true })).toHaveValue('33.5')
  await block('Shirt').getByRole('textbox', { name: 'Chest', exact: true }).fill('34')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('region', { name: 'Measurements', exact: true })).toContainText('34')
})
```

- [ ] **Step 2: Run every check**

Stop any running dev server first (see Global Constraints), then:

```bash
npm run typecheck && npm run lint && npm test && npm run test:db && npm run test:e2e && npm run build
```

Expected: all pass. If Playwright says its browser is missing, run `npx playwright install chromium` once. If a garment in the test database has extra fields, the "Other garments" locator fails: fix the test data, not the code.

- [ ] **Step 3: Look at the three screenshots**

Open `test-results/simple-measurements.png`, `simple-quantity.png` and `simple-sheet.png`. Check: rows line up label left and box right, nothing is cut off at the right edge, the quantity rows are easy to tap, and the print reads like the paper slip. Also focus a measurement by hand at 360 px wide: the `.25 .5 .75 +` chips must fit on one line. Fix what is wrong, and run that component's tests again.

- [ ] **Step 4: Commit**

```bash
git add tests && git commit -m "Simple order flow: browser test"
```

---

### Task 10: Going live (each step needs the owner of this repo to say yes)

- [ ] **Step 1:** Ask before pushing. Then push the branch and open a pull request that says what changes, that the setting starts on Detailed, and that **the migration must run before the merge**.
- [ ] **Step 2:** Ask before touching the live database. Then run `npm run db:migrate` (it uses `.env.local`). Expected: `applied 20270102000014_simple_order_flow.sql`. The version that is live keeps working: it sends the arguments it always did, and the new one defaults to null.
- [ ] **Step 3:** After a yes, merge. Check that an order opens, and that Settings shows Order flow on Detailed.
- [ ] **Step 4:** In the live Settings, check that Kurta, Koti, Blazer, Jodhpuri, Indo-western and Safari each have only Length, and add Sherwani with a Length if the shop wants it. Archive extra fields only with the shop owner's agreement: that hides them in both flows.
- [ ] **Step 5:** Switch to Simple and book one test order with the shop owner. Delete it afterwards from the order's menu if they want; its slip number is not reused.

**If something goes wrong:** switch the setting back to Detailed. Nothing else needs to be undone.
