-- The Simple order flow: every measurement on one sheet, then quantity and payment.
--
-- orders.measurement_sheet is null for an order booked the detailed way. Anything else, an empty
-- list included, is a Simple order, and holds the sheet as it was when the order was booked:
--   [{ person_id, garments: [{ garment_type_id, garment, fields: [{ id, label, type, value }] }] }]

alter table public.shop_settings
  add column order_flow text not null default 'detailed' check (order_flow in ('detailed', 'simple'));

alter table public.orders
  add column measurement_sheet jsonb check (measurement_sheet is null or jsonb_typeof(measurement_sheet) = 'array');

-- Checks a sheet as typed: [{ person_id, garments: [{ garment_type_id, values, changed }] }]. Null is fine: no sheet.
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

-- What was typed on the sheet becomes the person's current measurements. The rest of the sheet does not:
-- it may be older than what was measured since, on another phone or after this order was booked. So a
-- garment is skipped when the form says "changed": false, or when it is as in p_saved, the order's sheet
-- before an edit.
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
    where coalesce((g.e ->> 'changed')::boolean, true)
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
  p_tailor_name text default null,
  p_sheet jsonb default null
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
  v_sheet jsonb := nullif(p_sheet, 'null'::jsonb);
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
  perform private.check_sheet(p_account_id, v_sheet);
  if coalesce(p_advance_paise, 0) < 0 then
    raise exception 'bad_amount' using errcode = 'P0001';
  end if;
  if p_fixed_total_paise < 0 then
    raise exception 'bad_total' using errcode = 'P0001';
  end if;
  v_tailor_name := private.tailor_name_for(p_tailor_id, p_tailor_name);

  insert into public.orders as o
    (slip_no, client_ref, account_id, booking_date, delivery_date, adjustment_paise, fixed_total_paise, notes,
     tailor_id, tailor_name, measurement_sheet)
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
    v_tailor_name,
    private.freeze_sheet(v_sheet, null)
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
    -- On a Simple order the sheet decides what is saved.
    if v_garment is not null and v_sheet is null then
      perform private.save_order_measurements(v_order_id, (v_item ->> 'person_id')::uuid, v_garment, v_item -> 'values');
    end if;
  end loop;
  perform private.save_sheet_measurements(v_order_id, v_sheet, null);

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
  p_tailor_name text,
  p_sheet jsonb default null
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
  v_sheet jsonb := nullif(p_sheet, 'null'::jsonb);
  v_saved_sheet jsonb;
begin
  select o.account_id, o.status, o.measurement_sheet into v_account_id, v_status, v_saved_sheet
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
  perform private.check_sheet(v_account_id, v_sheet);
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
      measurement_sheet = case when v_sheet is null then o.measurement_sheet else private.freeze_sheet(v_sheet, v_saved_sheet) end,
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

    -- On a Simple order the sheet decides what is saved: a garment added from an old sheet is not a new measurement.
    if v_changed and v_garment is not null and v_sheet is null then
      perform private.save_order_measurements(p_order_id, v_person, v_garment, v_values);
    end if;
  end loop;
  perform private.save_sheet_measurements(p_order_id, v_sheet, v_saved_sheet);
end;
$$;
