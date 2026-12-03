# Umiya Stitch Studio: Order and Measurement App (Design)

Date: 2026-12-03
Repo: Infinitix-IT-Solutions/Umiya-Stitch-Studio
Status: draft, waiting for approval

## 1. Why

Umiya Stitch Studio (tailor shop, Gundawadi Main Road, Rajkot) writes every
order on a numbered carbon-copy paper slip (e.g. slip 1744). Measurements,
delivery dates and payments live only on paper. A repeat customer has to be
found by flipping through slip books, and part payments are not tracked.

The app replaces the slip book for the **owner, at the counter, on a phone**.

Success: a repeat customer walks in, the owner types a few digits of the
mobile number, picks the person, and sees their last bill and measurements
within seconds, then books the new order without re-measuring.

Source material: photo of slip 1744 (Gujarati labels) and a handwritten
requirement list (Name, C. Number, Pair, Shirt, Pant, Blazer, Koti, Kurta,
Jodhpuri, Indo, Safari, BD, DD, Customer No., Measurement customise, Notes,
Partial, Payment done, Remaining).

## 2. Goals, non-goals, anti-goals

Goals (v1)
- Customer search by mobile or name with live suggestions.
- One mobile number holds several family members, each with own measurements.
- Measurements per person per garment, using the shop's notation (39½, 19½+).
- Orders with an auto slip number, booking date, delivery date, garments.
- Payment in parts: total, paid so far, remaining.
- Garments and measurement fields editable by the owner (dynamic).
- Customer page shows last order (bill) and latest measurements.
- Works as a home-screen shortcut on the phone; UI built for one-hand touch.

Non-goals (v1)
- Nothing is sent to the customer (no WhatsApp, SMS, email).
- No WhatsApp API.
- No karigar login (planned later: read-only measurements).
- No offline mode: the app needs internet.
- No import of old paper slips.
- No app-store app.

Optional in v1 (built, switched off by default in Settings)
- Print slip and Share slip (phone share sheet, image or PDF).

Anti-goals (would be a failure even if it works)
- Slower than writing the paper slip at the counter.
- Losing measurements or customers (no backup).
- An old order changing when measurements or field definitions change later.
- Two orders getting the same slip number.

## 3. Constraints

- Users: one owner account in v1. Data model and access rules must allow a
  read-only "karigar" role later without migration pain.
- Device: Android/iPhone browser, portrait, small screen. Desktop works but is
  not the design target.
- Language: shop uses Gujarati labels and fraction notation (॥ = ½).
- Stack fixed by the developer: **Next.js + Supabase**, hosted on Vercel.
- Code lives in the Infinitix GitHub org; secrets never committed (see the
  Grevity-2 incident: Supabase password committed in appsettings files).

## 4. Approaches considered

| | A. React SPA + Supabase directly | **B. Next.js + Supabase (chosen)** | C. React + NestJS API + Postgres |
|---|---|---|---|
| Shape | Static app, Supabase does auth + data | Next.js App Router with server code, on Vercel | Infinitix Client-Management stack |
| Servers | None | Vercel-managed | Own API server |
| Trade-off | Business rules must live in SQL functions | More moving parts than A, server code available for printing/PDF and future features | Too heavy for one shop |

Chosen: **B**, by the developer. Business rules that must be atomic (slip
number, payment totals) still run inside Postgres so they stay correct
regardless of which code path calls them.

## 5. Decided by the developer

- Supabase (remote Postgres) for data.
- Next.js web app; the "mobile app" is the website added to the home screen,
  so the UI must feel like a mobile app (large touch targets, bottom actions,
  no hover-only interactions).
- Uniqueness is on mobile number. Names may repeat.
- One mobile → many family members, each with own measurements.
- Search by mobile or name, auto-suggest as you type, open last bill and
  measurement details.
- Order number = slip number, like the paper book. **The paper book is
  retired**: the app issues slip numbers, starting at 1745. The starting
  number is a Setting.
- Fields are dynamic.
- Customer gets nothing in v1. Karigar access not in v1. Print/share optional.
- **Backup**: Supabase Free plan plus an automatic **weekly export of all
  data to Google Drive**. Infinitix owns and pays for the accounts for now.
- **Language**: UI in English. Customer names typed in English letters.
- **"Pair" = quantity** of a garment on the order (`order_items.qty`).

## 6. Design

### 6.1 Data model (Postgres, Supabase)

```
shop_settings      1 row: shop name, address, phone, next_slip_start,
                   print_enabled, share_enabled

accounts           id, mobile (unique, 10 digits, normalised),
                   alt_mobile (nullable), created_at
  └─ people        id, account_id, customer_no (unique, auto), name, notes,
                   archived_at
       └─ measurement_sets   id, person_id, garment_type_id, values jsonb,
                             taken_at, order_id (nullable)
                             append-only: newest row = current measurements

garment_types      id, name, sort_order, archived_at
  └─ measurement_fields  id, garment_type_id, label, field_type
                         ('number' | 'text' | 'choice'), choices text[],
                         sort_order, archived_at

orders             id, slip_no (unique), account_id, booking_date,
                   delivery_date, status, adjustment_paise (+ extra /
                   − discount), notes, created_at
  ├─ order_items   id, order_id, person_id, garment_type_id (nullable:
                   null = "Other" line such as alteration, fabric),
                   item_name (snapshot), qty, rate_paise,
                   measurements (snapshot jsonb with labels + values),
                   delivered_at (nullable), notes
  └─ payments      id, order_id, amount_paise, paid_on, method (cash/UPI/
                   other), note

shop_members       user_id, role ('owner' now; 'karigar' later)
```

Rules
- **Mobile**: store 10 digits only (strip +91, spaces, leading 0). Unique.
- **Customer No.**: auto number per person, never reused.
- **Measurement value**: `{ "<field_id>": { "v": 39.5, "loose": true } }`.
  Input and display use the shop notation: whole number plus ¼ ½ ¾, and a
  "+" loose marker. Shown as `39½+`. Blank fields are allowed.
- **History**: saving measurements adds a new `measurement_sets` row; the
  latest per (person, garment) is "current". Older rows remain viewable.
- **Snapshots**: an order item copies the garment name, field labels and
  values at booking time. Renaming a field or re-measuring never changes an
  old order.
- **Archive, never delete** garments, fields and people that are referenced.
- **Money** in integer paise. Remaining = total − sum(payments), computed in
  SQL (view or function), never stored separately.
- **Slip number**: Postgres sequence, assigned inside the "create order"
  function. Starting value set in Settings (e.g. 1745 to continue the paper
  book); it can only move forward. Gaps (cancelled orders) are acceptable.
- **Order status**: booked → ready → delivered; or cancelled. Single
  pieces can be marked delivered on their own (`order_items.delivered_at`),
  for when a shirt goes before the pant. One delivery date per order.
- **One slip, several family members**: an order belongs to an account;
  each item names the person it is for. "Last order" for a person = the
  latest order that has an item for them.
- **Total** = sum(qty × rate) + adjustment (discount or extra charge).
  Computed in SQL, not typed in.
- **Editing**: everything on an order can be edited until it is delivered
  or cancelled. Editing an item's measurements re-snapshots that item and
  saves a new measurement set. Payments can be deleted, through a function
  that writes an audit row. If payments exceed the total, the order shows
  "Refund due ₹X" instead of a negative remaining.
- **Field types**: number (shop notation, ½ and +), text, or choice (e.g.
  collar type). Choice options are edited in Settings.
- **Mobile edge cases**: mobile is required, since it is the key. A person
  can be moved to another account (e.g. a son gets his own phone).
  `accounts.alt_mobile` (optional) is searchable too.

Seed data: garment types Shirt, Pant, Blazer, Koti, Kurta, Jodhpuri,
Indo-western, Safari, with fields from slip 1744 where known:
- Pant: Length, Waist, Seat, Thigh, Knee, Bottom, Rise (જો.)
- Shirt: Length, Shoulder, Sleeve, Chest, Stomach, Seat, Collar
- Others: Length only, owner adds the rest in Settings.

### 6.2 Access and security

- Supabase Auth, email + password, one owner user.
- Row Level Security on every table: allowed only if `auth.uid()` is in
  `shop_members`. Karigar later gets SELECT on people (name only),
  measurement_sets, garment tables, and nothing on payments or mobile numbers.
- Supabase service-role key only on the server (Vercel env vars), never in
  the browser bundle or git. `.env*` in `.gitignore`; `.env.example` committed.

### 6.3 Screens (phone, portrait)

```
Home
 ├─ search box (top, autofocus)
 ├─ "Due today / overdue" deliveries list
 └─ [+ New order] (bottom button)

Search suggestions (as you type, debounced)
 digits  → match mobile (prefix/contains) and slip no.
 letters → match name (case-insensitive, contains)
 each row: name · mobile · Cust#  · last slip/date

Customer (account) page
 ├─ mobile, family members (tabs or list) [+ add member]
 └─ selected person:
     ├─ Last order card: slip no, dates, garments, total/paid/remaining
     ├─ Measurements per garment (latest) [edit] [history]
     ├─ All orders list
     └─ [New order for this person]

New / edit order
 person → garments (+qty, rate) → measurements per garment
 (prefilled from latest, editable; edits save a new measurement set)
 → booking date (today), delivery date → total → advance payment → Save

Order page
 slip no, status buttons, items with measurement snapshot,
 payments list [+ add payment], remaining, [Print] [Share] if enabled

Settings
 shop details, slip start number, garments & fields (add, rename,
 reorder, archive), print/share toggles, last backup date
```

- New customer flow starts from search: if the mobile is not found, offer
  "Add new customer with this number".
- Measurement entry: numeric keypad, quick chips for ¼ ½ ¾ and +.
- Home-screen install: web app manifest, icons, `display: standalone`.

### 6.4 Tech

- Next.js (App Router) + TypeScript (strict), Tailwind CSS, shadcn/ui.
- `@supabase/ssr` for auth cookies; server actions / route handlers for
  writes; reads through Supabase client under RLS.
- Zod validation for every form, on server as well as client.
- Supabase migrations checked into the repo (`supabase/migrations`).
- Hosting: Vercel, env vars for Supabase URL and keys. Accounts owned by
  Infinitix. Note: Vercel's Hobby plan terms exclude commercial use; the plan
  choice is Infinitix's.
- Weekly backup: a scheduled job (Vercel Cron, once a week) exports every
  table (JSON, plus an .xlsx a person can open) and uploads it to an
  Infinitix Google Drive folder through a Google service account. Keeps the
  last 12 exports. A failed export must be visible (e.g. "Last backup" date
  in Settings, red if older than 8 days). The weekly job also keeps the free
  Supabase project from pausing.
- Supabase Free pauses a project after 7 days without activity; normal shop
  use prevents this.
- Fonts and UI copy: English only in v1. Field labels are free text, so
  the owner may type Gujarati labels in Settings if wanted.
- Print: A5 print stylesheet of the order slip. Share: generate image/PDF
  and call the Web Share API; fall back to download.

## 7. Calls made by the designer (not asked of the developer)

- Orders belong to an account (mobile); each item names the person, so one
  slip can cover several family members.
- Pieces can be marked delivered one by one; one delivery date per order.
- Total = items + adjustment (discount / extra); "Other" lines allowed for
  alterations or fabric, with no measurements.
- Orders editable until delivered/cancelled; payment deletes are audited;
  overpayment shows "Refund due".
- Measurement fields can be number, text or choice.
- Optional second mobile per account; a person can move to another account.
- Measurement history kept (append-only); orders keep a frozen snapshot.

## 8. Left to the builder

- Exact component layout, colours, icons (mobile-first, large targets).
- Search implementation (ILIKE, pg_trgm, or RPC) as long as suggestions feel
  instant for a few thousand customers.
- Server action vs RPC split, as long as slip number and payment totals stay
  atomic in Postgres.
- Test approach (unit for notation parsing, money; e2e for the order flow).
- PDF/image generation library for Share.
