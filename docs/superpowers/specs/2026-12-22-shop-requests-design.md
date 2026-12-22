# Shop requests: delete order, tailors, Excel download, small fixes

Date: 2026-12-22. Delivered as three pull requests, each with its own tests.

## Goal

The owner asked for a list of changes after using the app. This spec records what was agreed, what turned out to exist already, and what each pull request changes.

Dropped by the owner: "Split number" (they no longer remember what it meant).

## Already in the app (no work)

- **Google Drive backup.** `src/server/backup/*` and `/api/cron/backup` upload a JSON file and an `.xlsx` (one sheet per table) to Drive every week and keep the newest 12. Settings shows the last run. PR 3 only checks that it runs in production.
- **Same name, different mobile number.** Only `accounts.mobile` is unique. `people.name` may repeat, and search rows already show the full mobile and `#customer_no`, so two customers with one name are told apart. A test now pins this down.

## PR 1: Quick fixes

### Delete order

- `public.delete_order(p_order_id uuid)`: one transaction that removes the order for good, any status.
  - `measurement_sets.order_id` is set to null, so the customer's saved measurements stay.
  - Deletes `payment_audit`, `payments` and `order_items` rows of the order, then the order.
  - Raises `order_not_found` when the id is unknown.
  - The slip number is not reused.
- `deleteOrderAction(orderId)` in `src/app/(app)/orders/actions.ts`: validates the id, checks the login, calls the function, then sends the user to `/orders`.
- "Delete order" in the order page's More menu, behind a confirm sheet that says what is lost (items, payments and their total). The menu now shows on every order, not only open ones; Cancel order stays open-only.
- Restore is the weekly Drive backup only. The confirm sheet says "This can't be undone."

### Delivery date off the measurement print

The Measurements layout in `slip-view.tsx` no longer shows "Delivery …". The bill keeps it, and so do the order screens.

### Notes on every garment

The item `notes` field (max 200 letters) already travels through the draft, schema, DB and both slips, but no input exists. Each item line in the order form's items step gets an optional "Note" input, for garments and for "Other" lines. Editing an order loads and saves the note.

### Same-name customers

No UI change. A search-box component test checks that two rows with the same name but different mobiles both show, each with its own mobile.

## PR 2: Tailors

- `tailors (id, name unique case-insensitive, created_at)`.
- `orders.tailor_id` (nullable, `on delete set null`) and `orders.tailor_name` (a copy of the name at booking time, so old orders keep it after a rename or delete). A one-off name typed by hand sets only `tailor_name`.
- `create_order` and `update_order` take `p_tailor_id` and `p_tailor_name` (built on the latest versions from migration 10).
- Settings gets a Tailors section: add, rename, delete.
- Order form, last step: chips from the list plus "Other" with a text box. The field is optional.
- Shown on the order page and the edit screen. Never on the bill or the measurement print.
- `tailors` joins `BACKUP_TABLES`.

## PR 3: Excel download

- "Download Excel" button in Settings, backed by an authenticated route that returns the same workbook `exportAll` builds for the backup (every table, one sheet each).
- Check the production backup: `CRON_SECRET`, Drive credentials, last-run status.

## Testing

- Unit and component tests with Vitest (`npm test`); DB tests against the Neon test branch (`npm run test:db`); Playwright for the user flows (`npm run test:e2e`).
- Every behaviour change starts with a failing test.
