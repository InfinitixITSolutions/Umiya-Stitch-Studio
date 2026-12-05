-- Umiya Stitch Studio: tables, types, sequences and indexes.
--
-- Conventions
--   * Money is integer paise (₹1 = 100). Totals are computed, never stored.
--   * Dates (booking, delivery, paid on) are shop-local calendar dates (Asia/Kolkata).
--   * Garments, fields and people that are referenced are archived (archived_at), never deleted.

create extension if not exists pg_trgm;

create type public.order_status as enum ('booked', 'ready', 'delivered', 'cancelled');
create type public.field_type as enum ('number', 'text', 'choice');
create type public.payment_method as enum ('cash', 'upi', 'other');

-- Customer numbers are per person and never reused. Slip numbers continue the paper book.
create sequence public.customer_no_seq as integer start 1;
create sequence public.slip_no_seq as integer start 1745;

-- One row: the shop's details and switches.
create table public.shop_settings (
  id smallint primary key default 1 check (id = 1),
  name text not null,
  address text not null default '',
  phone text not null default '',
  next_slip_start integer not null default 1745,
  print_enabled boolean not null default false,
  share_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

-- The app's own logins (email + password hash). Replaces Supabase Auth.
create table public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email))),
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- Who may use the app. v1 has one owner; 'karigar' (read-only) is planned.
create table public.shop_members (
  user_id uuid primary key references public.app_users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'karigar')),
  created_at timestamptz not null default now()
);

-- A mobile number. Unique: it is how a customer is found again.
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  mobile text not null unique check (mobile ~ '^[6-9][0-9]{9}$'),
  alt_mobile text check (alt_mobile ~ '^[6-9][0-9]{9}$'),
  created_at timestamptz not null default now()
);

create index accounts_mobile_pattern_idx on public.accounts (mobile text_pattern_ops);
create index accounts_alt_mobile_pattern_idx on public.accounts (alt_mobile text_pattern_ops)
  where alt_mobile is not null;

-- A person (family member) on an account. Names may repeat.
create table public.people (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id),
  customer_no integer not null unique default nextval('public.customer_no_seq'),
  name text not null check (btrim(name) <> ''),
  notes text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

alter sequence public.customer_no_seq owned by public.people.customer_no;

create index people_account_id_idx on public.people (account_id);
create index people_name_trgm_idx on public.people using gin (name gin_trgm_ops);

-- Garments and their measurement fields are edited by the owner in Settings.
create table public.garment_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.measurement_fields (
  id uuid primary key default gen_random_uuid(),
  garment_type_id uuid not null references public.garment_types (id),
  label text not null check (btrim(label) <> ''),
  field_type public.field_type not null default 'number',
  choices text[],
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  constraint measurement_fields_choices_check
    check (field_type <> 'choice' or coalesce(cardinality(choices), 0) > 0)
);

create index measurement_fields_garment_idx on public.measurement_fields (garment_type_id, sort_order);

-- An order is one slip. It belongs to an account; each item names the person it is for.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  slip_no integer not null unique,
  -- Made once per draft on the phone: a repeated save returns the same order.
  client_ref uuid not null unique,
  account_id uuid not null references public.accounts (id),
  booking_date date not null,
  delivery_date date not null,
  status public.order_status not null default 'booked',
  -- Added to the items total: positive = extra charge, negative = discount.
  adjustment_paise integer not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_delivery_after_booking check (delivery_date >= booking_date)
);

create index orders_account_id_idx on public.orders (account_id);
create index orders_open_delivery_idx on public.orders (delivery_date) where status in ('booked', 'ready');

-- Append-only: the newest set per (person, garment) is the current measurements.
create table public.measurement_sets (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id),
  garment_type_id uuid not null references public.garment_types (id),
  -- { "<field id>": {"v": 39.5, "loose": false} | {"t": "..."} | {"c": "..."} }
  values jsonb not null default '{}'::jsonb,
  -- Wall-clock time, so two sets saved in one transaction still have an order.
  taken_at timestamptz not null default clock_timestamp(),
  order_id uuid references public.orders (id)
);

create index measurement_sets_current_idx
  on public.measurement_sets (person_id, garment_type_id, taken_at desc);
create index measurement_sets_order_id_idx on public.measurement_sets (order_id) where order_id is not null;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  person_id uuid not null references public.people (id),
  -- Null for an "Other" line such as an alteration or fabric.
  garment_type_id uuid references public.garment_types (id),
  -- The garment name at booking time (or the typed name of an "Other" line).
  item_name text not null check (btrim(item_name) <> ''),
  qty integer not null default 1 check (qty >= 1),
  rate_paise integer not null default 0 check (rate_paise >= 0),
  -- Frozen copy of the measurements at booking time:
  -- { "garment": "Shirt", "fields": [{ "id", "label", "type", "value" }] }
  measurements jsonb,
  delivered_at timestamptz,
  notes text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_person_id_idx on public.order_items (person_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  amount_paise integer not null check (amount_paise > 0),
  paid_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  method public.payment_method not null default 'cash',
  note text not null default '',
  created_at timestamptz not null default now()
);

create index payments_order_id_idx on public.payments (order_id);

-- A copy of every deleted payment, with who deleted it and when.
create table public.payment_audit (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null,
  order_id uuid not null references public.orders (id),
  amount_paise integer not null,
  method public.payment_method not null,
  paid_on date not null,
  note text not null default '',
  deleted_by uuid,
  deleted_at timestamptz not null default now()
);

create index payment_audit_order_id_idx on public.payment_audit (order_id);

-- One row per weekly backup attempt.
create table public.backup_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  ok boolean not null,
  file_name text,
  error text
);
