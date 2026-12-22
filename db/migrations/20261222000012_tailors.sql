-- Tailors: the people who stitch for the shop, and which one an order was given to.
--
-- The shop keeps a list of tailors (Settings). An order names one tailor, or none:
--   * a tailor from the list: orders.tailor_id points at it;
--   * a one-off name typed on the order: only orders.tailor_name is set, and the list is not touched.
-- orders.tailor_name is always a copy of the name at booking time, so an order keeps showing
-- the tailor it was given to after that tailor is renamed or deleted (tailor_id then becomes null).
-- The tailor is never on the bill or the measurement print.
--
-- New error codes: unknown_tailor (the id is not in the list), tailor_name_long (a one-off name over 40 letters).

create table public.tailors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and char_length(name) <= 40),
  created_at timestamptz not null default now()
);

-- One tailor per name, ignoring capitals and spaces around it.
create unique index tailors_name_key on public.tailors (lower(btrim(name)));

alter table public.orders
  add column tailor_id uuid references public.tailors (id) on delete set null,
  add column tailor_name text check (tailor_name is null or (btrim(tailor_name) <> '' and char_length(tailor_name) <= 40));

create index orders_tailor_id_idx on public.orders (tailor_id) where tailor_id is not null;

-- The name an order keeps: the listed tailor's name, else the typed one-off name, else null.
create or replace function private.tailor_name_for(p_tailor_id uuid, p_tailor_name text)
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_name text;
begin
  if p_tailor_id is not null then
    select t.name into v_name from public.tailors t where t.id = p_tailor_id;
    if not found then
      raise exception 'unknown_tailor' using errcode = 'P0001';
    end if;
    return v_name;
  end if;

  v_name := nullif(btrim(coalesce(p_tailor_name, '')), '');
  if char_length(v_name) > 40 then
    raise exception 'tailor_name_long' using errcode = 'P0001';
  end if;
  return v_name;
end;
$$;

-- Both functions gain two last arguments; the old signatures go so a call is never ambiguous.
-- update_order's have no default on purpose, as with the fixed total: null there means "no tailor",
-- so a caller that predates tailors and leaves them out must fail, not clear the tailor of an order it edits.
-- create_order's default to null: leaving them out books an order with no tailor.
drop function public.create_order(uuid, uuid, date, date, integer, text, jsonb, integer, public.payment_method, integer);
drop function public.update_order(uuid, date, date, integer, text, jsonb, integer);

create or replace function public.create_order(
  p_client_ref uuid,
  p_account_id uuid,
  p_booking_date date,
  p_delivery_date date,
  p_adjustment_paise integer,
  p_notes text,
  p_items jsonb,
  p_advance_paise integer,
  p_advance_method public.payment_method,
  p_fixed_total_paise integer default null,
  p_tailor_id uuid default null,
  p_tailor_name text default null
)
returns table (order_id uuid, slip_no integer)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_order_id uuid;
  v_slip integer;
  v_item jsonb;
  v_sort bigint;
  v_garment uuid;
  v_tailor_name text;
begin
  if p_client_ref is null then
    raise exception 'client_ref_required' using errcode = 'P0001';
  end if;

  -- A repeated save (double tap, retry after a timeout) returns the order already made.
  select o.id, o.slip_no into v_order_id, v_slip
  from public.orders o
  where o.client_ref = p_client_ref;
  if found then
    return query select v_order_id, v_slip;
    return;
  end if;

  perform private.check_order_input(p_account_id, p_booking_date, p_delivery_date, p_adjustment_paise, p_items);
  if coalesce(p_advance_paise, 0) < 0 then
    raise exception 'bad_amount' using errcode = 'P0001';
  end if;
  if p_fixed_total_paise < 0 then
    raise exception 'bad_total' using errcode = 'P0001';
  end if;
  v_tailor_name := private.tailor_name_for(p_tailor_id, p_tailor_name);

  insert into public.orders as o
    (slip_no, client_ref, account_id, booking_date, delivery_date, adjustment_paise, fixed_total_paise, notes,
     tailor_id, tailor_name)
  values (
    nextval('public.slip_no_seq'),
    p_client_ref,
    p_account_id,
    p_booking_date,
    p_delivery_date,
    coalesce(p_adjustment_paise, 0),
    p_fixed_total_paise,
    coalesce(p_notes, ''),
    p_tailor_id,
    v_tailor_name
  )
  on conflict (client_ref) do nothing
  returning o.id, o.slip_no into v_order_id, v_slip;

  if v_order_id is null then
    -- A parallel request with the same client_ref saved first.
    select o.id, o.slip_no into v_order_id, v_slip
    from public.orders o
    where o.client_ref = p_client_ref;
    return query select v_order_id, v_slip;
    return;
  end if;

  for v_item, v_sort in
    select e, n from jsonb_array_elements(p_items) with ordinality as t (e, n)
  loop
    perform private.insert_order_item(v_order_id, v_item, v_sort::integer);
    v_garment := nullif(v_item ->> 'garment_type_id', '')::uuid;
    if v_garment is not null then
      perform private.save_order_measurements(v_order_id, (v_item ->> 'person_id')::uuid, v_garment, v_item -> 'values');
    end if;
  end loop;

  if coalesce(p_advance_paise, 0) > 0 then
    insert into public.payments (order_id, amount_paise, method, paid_on, note)
    values (v_order_id, p_advance_paise, coalesce(p_advance_method, 'cash'), p_booking_date, 'Advance');
  end if;

  return query select v_order_id, v_slip;
end;
$$;

create or replace function public.update_order(
  p_order_id uuid,
  p_booking_date date,
  p_delivery_date date,
  p_adjustment_paise integer,
  p_notes text,
  p_items jsonb,
  p_fixed_total_paise integer,
  p_tailor_id uuid,
  p_tailor_name text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account_id uuid;
  v_status public.order_status;
  v_item jsonb;
  v_sort bigint;
  v_item_id uuid;
  v_person uuid;
  v_garment uuid;
  v_values jsonb;
  v_existing public.order_items;
  v_changed boolean;
  v_tailor_name text;
begin
  select o.account_id, o.status into v_account_id, v_status
  from public.orders o
  where o.id = p_order_id
  for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_status in ('delivered', 'cancelled') then
    raise exception 'order_locked' using errcode = 'P0001';
  end if;

  perform private.check_order_input(v_account_id, p_booking_date, p_delivery_date, p_adjustment_paise, p_items);
  if p_fixed_total_paise < 0 then
    raise exception 'bad_total' using errcode = 'P0001';
  end if;
  v_tailor_name := private.tailor_name_for(p_tailor_id, p_tailor_name);

  if exists (
    select 1
    from jsonb_array_elements(p_items) e
    where nullif(e ->> 'id', '') is not null
      and not exists (
        select 1 from public.order_items oi
        where oi.id = (e ->> 'id')::uuid
          and oi.order_id = p_order_id
      )
  ) then
    raise exception 'item_not_in_order' using errcode = 'P0001';
  end if;

  update public.orders o
  set booking_date = p_booking_date,
      delivery_date = p_delivery_date,
      adjustment_paise = coalesce(p_adjustment_paise, 0),
      fixed_total_paise = p_fixed_total_paise,
      notes = coalesce(p_notes, ''),
      tailor_id = p_tailor_id,
      tailor_name = v_tailor_name,
      updated_at = now()
  where o.id = p_order_id;

  delete from public.order_items oi
  where oi.order_id = p_order_id
    and oi.id not in (
      select (e ->> 'id')::uuid
      from jsonb_array_elements(p_items) e
      where nullif(e ->> 'id', '') is not null
    );

  for v_item, v_sort in
    select e, n from jsonb_array_elements(p_items) with ordinality as t (e, n)
  loop
    v_item_id := nullif(v_item ->> 'id', '')::uuid;
    v_person := (v_item ->> 'person_id')::uuid;
    v_garment := nullif(v_item ->> 'garment_type_id', '')::uuid;
    v_values := private.clean_values(v_item -> 'values');

    if v_item_id is null then
      perform private.insert_order_item(p_order_id, v_item, v_sort::integer);
      v_changed := true;
    else
      select oi.* into v_existing from public.order_items oi where oi.id = v_item_id;
      v_changed := v_existing.person_id is distinct from v_person
        or v_existing.garment_type_id is distinct from v_garment
        or coalesce(private.snapshot_values(v_existing.measurements), '{}'::jsonb)
           is distinct from coalesce(v_values, '{}'::jsonb);

      update public.order_items oi
      set person_id = v_person,
          garment_type_id = v_garment,
          item_name = case
            when v_garment is null then btrim(v_item ->> 'item_name')
            when v_changed then (select g.name from public.garment_types g where g.id = v_garment)
            else oi.item_name
          end,
          qty = (v_item ->> 'qty')::integer,
          rate_paise = (v_item ->> 'rate_paise')::integer,
          measurements = case
            when v_garment is null then null
            when v_changed then private.item_snapshot(v_garment, v_values)
            else oi.measurements
          end,
          notes = coalesce(v_item ->> 'notes', ''),
          sort_order = v_sort::integer
      where oi.id = v_item_id;
    end if;

    if v_changed and v_garment is not null then
      perform private.save_order_measurements(p_order_id, v_person, v_garment, v_values);
    end if;
  end loop;
end;
$$;
