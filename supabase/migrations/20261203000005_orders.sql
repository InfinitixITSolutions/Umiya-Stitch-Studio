-- Orders: slip numbers, items with frozen measurements, totals and payments.
--
-- Every rule that must be atomic lives here: the slip number, the double-tap
-- guard (client_ref), item snapshots, and payment deletes with an audit row.
--
-- Error codes: client_ref_required, no_items, dates_required, delivery_before_booking,
-- bad_qty, bad_rate, item_name_required, person_not_in_account, unknown_garment,
-- unknown_field, bad_value, bad_adjustment, bad_amount, order_not_found, order_locked,
-- item_not_in_order, item_not_found, bad_status_change, order_cancelled,
-- payment_not_found, slip_start_too_low (detail = last slip no.), not_allowed.

-- Helpers that are not part of the API (PostgREST only exposes `public`).
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- JSON null and {} both mean "no measurements".
create or replace function private.clean_values(p_values jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_values is null or jsonb_typeof(p_values) = 'null' or p_values = '{}'::jsonb then null
    else p_values
  end;
$$;

-- Raises unknown_field / bad_value unless every key is a field of the garment with a well-formed value.
create or replace function private.check_measurement_values(p_garment_type_id uuid, p_values jsonb)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_values jsonb := private.clean_values(p_values);
  v_key text;
  v_type public.field_type;
begin
  if v_values is null then
    return;
  end if;
  if jsonb_typeof(v_values) <> 'object' then
    raise exception 'bad_value' using errcode = 'P0001';
  end if;
  for v_key in select jsonb_object_keys(v_values) loop
    select f.field_type into v_type
    from public.measurement_fields f
    where f.garment_type_id = p_garment_type_id
      and f.id::text = v_key;
    if not found then
      raise exception 'unknown_field' using errcode = 'P0001', detail = v_key;
    end if;
    if not coalesce(public.measurement_value_ok(v_type, v_values -> v_key), false) then
      raise exception 'bad_value' using errcode = 'P0001', detail = v_key;
    end if;
  end loop;
end;
$$;

-- The frozen copy kept on an order item: the garment name and, for each filled
-- field, its id, label, type and value (in the garment's field order).
create or replace function private.item_snapshot(p_garment_type_id uuid, p_values jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'garment', g.name,
    'fields', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', f.id, 'label', f.label, 'type', f.field_type, 'value', v.value)
        order by f.sort_order, f.created_at
      )
      from public.measurement_fields f
      join jsonb_each(coalesce(private.clean_values(p_values), '{}'::jsonb)) v on v.key = f.id::text
      where f.garment_type_id = g.id
    ), '[]'::jsonb)
  )
  from public.garment_types g
  where g.id = p_garment_type_id;
$$;

-- {field id: value} read back from a snapshot.
create or replace function private.snapshot_values(p_snapshot jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(f ->> 'id', f -> 'value'), '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_snapshot -> 'fields', '[]'::jsonb)) f;
$$;

-- Checks an order before it is saved (shared by create_order and update_order).
create or replace function private.check_order_input(
  p_account_id uuid,
  p_booking_date date,
  p_delivery_date date,
  p_adjustment_paise integer,
  p_items jsonb
)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_garment uuid;
  v_items_total bigint := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'no_items' using errcode = 'P0001';
  end if;
  if p_booking_date is null or p_delivery_date is null then
    raise exception 'dates_required' using errcode = 'P0001';
  end if;
  if p_delivery_date < p_booking_date then
    raise exception 'delivery_before_booking' using errcode = 'P0001';
  end if;

  for v_item in select e from jsonb_array_elements(p_items) e loop
    if coalesce((v_item ->> 'qty')::integer, 0) < 1 then
      raise exception 'bad_qty' using errcode = 'P0001';
    end if;
    if (v_item ->> 'rate_paise') is null or (v_item ->> 'rate_paise')::integer < 0 then
      raise exception 'bad_rate' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.people p
      where p.id = (v_item ->> 'person_id')::uuid
        and p.account_id = p_account_id
    ) then
      raise exception 'person_not_in_account' using errcode = 'P0001';
    end if;

    v_garment := nullif(v_item ->> 'garment_type_id', '')::uuid;
    if v_garment is null then
      if btrim(coalesce(v_item ->> 'item_name', '')) = '' then
        raise exception 'item_name_required' using errcode = 'P0001';
      end if;
    else
      if not exists (select 1 from public.garment_types g where g.id = v_garment) then
        raise exception 'unknown_garment' using errcode = 'P0001';
      end if;
      perform private.check_measurement_values(v_garment, v_item -> 'values');
    end if;

    v_items_total := v_items_total + (v_item ->> 'qty')::bigint * (v_item ->> 'rate_paise')::bigint;
  end loop;

  if v_items_total + coalesce(p_adjustment_paise, 0) < 0 then
    raise exception 'bad_adjustment' using errcode = 'P0001';
  end if;
end;
$$;

-- Inserts one order item with its snapshot.
create or replace function private.insert_order_item(p_order_id uuid, p_item jsonb, p_sort integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_garment uuid := nullif(p_item ->> 'garment_type_id', '')::uuid;
  v_name text;
  v_snapshot jsonb;
begin
  if v_garment is null then
    v_name := btrim(p_item ->> 'item_name');
  else
    select g.name into v_name from public.garment_types g where g.id = v_garment;
    v_snapshot := private.item_snapshot(v_garment, p_item -> 'values');
  end if;

  insert into public.order_items as oi
    (order_id, person_id, garment_type_id, item_name, qty, rate_paise, measurements, notes, sort_order)
  values (
    p_order_id,
    (p_item ->> 'person_id')::uuid,
    v_garment,
    v_name,
    (p_item ->> 'qty')::integer,
    (p_item ->> 'rate_paise')::integer,
    v_snapshot,
    coalesce(p_item ->> 'notes', ''),
    p_sort
  )
  returning oi.id into v_id;

  return v_id;
end;
$$;

-- Measurements typed on an order become the person's new current set,
-- unless they are the same as the current set (then history stays unchanged).
create or replace function private.save_order_measurements(
  p_order_id uuid,
  p_person_id uuid,
  p_garment_type_id uuid,
  p_values jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_values jsonb := private.clean_values(p_values);
  v_current jsonb;
begin
  if v_values is null then
    return;
  end if;
  select pcm."values" into v_current
  from public.person_current_measurements pcm
  where pcm.person_id = p_person_id
    and pcm.garment_type_id = p_garment_type_id;
  if v_current is distinct from v_values then
    insert into public.measurement_sets (person_id, garment_type_id, "values", order_id)
    values (p_person_id, p_garment_type_id, v_values, p_order_id);
  end if;
end;
$$;

-- The slip number the next order will get (does not use it up).
create or replace function public.next_slip_no()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select (case when s.is_called then s.last_value + 1 else s.last_value end)::integer
  from public.slip_no_seq s;
$$;

-- Books an order in one transaction: slip number, items with snapshots,
-- measurement sets and the advance payment.
-- p_items: [{ person_id, garment_type_id | null, item_name (for "Other"), qty, rate_paise, values | null, notes }]
create or replace function public.create_order(
  p_client_ref uuid,
  p_account_id uuid,
  p_booking_date date,
  p_delivery_date date,
  p_adjustment_paise integer,
  p_notes text,
  p_items jsonb,
  p_advance_paise integer,
  p_advance_method public.payment_method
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

  insert into public.orders as o
    (slip_no, client_ref, account_id, booking_date, delivery_date, adjustment_paise, notes)
  values (
    nextval('public.slip_no_seq'),
    p_client_ref,
    p_account_id,
    p_booking_date,
    p_delivery_date,
    coalesce(p_adjustment_paise, 0),
    coalesce(p_notes, '')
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

-- Edits an open order. Items with an id are updated in place (delivered_at is
-- kept), items without one are added, and items left out are removed. An item's
-- snapshot is only rebuilt when its measurements (or garment or person) changed.
create or replace function public.update_order(
  p_order_id uuid,
  p_booking_date date,
  p_delivery_date date,
  p_adjustment_paise integer,
  p_notes text,
  p_items jsonb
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
      notes = coalesce(p_notes, ''),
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

-- booked ⇄ ready → delivered (→ ready to undo); booked or ready → cancelled.
-- Delivering an order marks every piece delivered; undoing it clears them.
create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_from public.order_status;
begin
  select o.status into v_from
  from public.orders o
  where o.id = p_order_id
  for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_from = p_status then
    return;
  end if;
  if not (
    (v_from = 'booked' and p_status in ('ready', 'delivered', 'cancelled'))
    or (v_from = 'ready' and p_status in ('booked', 'delivered', 'cancelled'))
    or (v_from = 'delivered' and p_status = 'ready')
  ) then
    raise exception 'bad_status_change' using errcode = 'P0001';
  end if;

  update public.orders o set status = p_status, updated_at = now() where o.id = p_order_id;

  if p_status = 'delivered' then
    update public.order_items oi
    set delivered_at = now()
    where oi.order_id = p_order_id and oi.delivered_at is null;
  elsif v_from = 'delivered' then
    update public.order_items oi
    set delivered_at = null
    where oi.order_id = p_order_id;
  end if;
end;
$$;

-- One piece handed over (or not). When every piece is delivered, so is the order.
create or replace function public.mark_item_delivered(p_item_id uuid, p_delivered boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_status public.order_status;
begin
  select oi.order_id into v_order_id from public.order_items oi where oi.id = p_item_id;
  if not found then
    raise exception 'item_not_found' using errcode = 'P0001';
  end if;
  select o.status into v_status from public.orders o where o.id = v_order_id for update;
  if v_status = 'cancelled' then
    raise exception 'order_locked' using errcode = 'P0001';
  end if;

  update public.order_items oi
  set delivered_at = case when p_delivered then coalesce(oi.delivered_at, now()) else null end
  where oi.id = p_item_id;

  if p_delivered then
    if v_status <> 'delivered' and not exists (
      select 1 from public.order_items oi
      where oi.order_id = v_order_id and oi.delivered_at is null
    ) then
      update public.orders o set status = 'delivered', updated_at = now() where o.id = v_order_id;
    end if;
  elsif v_status = 'delivered' then
    update public.orders o set status = 'ready', updated_at = now() where o.id = v_order_id;
  end if;
end;
$$;

create or replace function public.add_payment(
  p_order_id uuid,
  p_amount_paise integer,
  p_method public.payment_method,
  p_paid_on date,
  p_note text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.order_status;
  v_id uuid;
begin
  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'bad_amount' using errcode = 'P0001';
  end if;
  select o.status into v_status from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_status = 'cancelled' then
    raise exception 'order_cancelled' using errcode = 'P0001';
  end if;

  insert into public.payments as pm (order_id, amount_paise, method, paid_on, note)
  values (
    p_order_id,
    p_amount_paise,
    coalesce(p_method, 'cash'),
    coalesce(p_paid_on, (now() at time zone 'Asia/Kolkata')::date),
    coalesce(p_note, '')
  )
  returning pm.id into v_id;

  return v_id;
end;
$$;

-- Deletes a payment, keeping a copy in payment_audit with who deleted it.
create or replace function public.delete_payment(p_payment_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.payment_audit (payment_id, order_id, amount_paise, method, paid_on, note, deleted_by)
  select pm.id, pm.order_id, pm.amount_paise, pm.method, pm.paid_on, pm.note, (select auth.uid())
  from public.payments pm
  where pm.id = p_payment_id;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;

  delete from public.payments pm where pm.id = p_payment_id;
end;
$$;

-- Moves the next slip number forward (never back, never onto a used number).
-- Runs with the owner's rights because setval needs them, so it checks membership itself.
create or replace function public.set_slip_start(p_next integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last integer;
begin
  if not public.is_shop_member() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- One change at a time.
  perform 1 from public.shop_settings s where s.id = 1 for update;

  v_last := greatest(coalesce((select max(o.slip_no) from public.orders o), 0), public.next_slip_no() - 1);
  if p_next is null or p_next <= v_last then
    raise exception 'slip_start_too_low' using errcode = 'P0001', detail = v_last::text;
  end if;

  perform setval('public.slip_no_seq', p_next, false);
  update public.shop_settings s set next_slip_start = p_next, updated_at = now() where s.id = 1;
end;
$$;

-- Total = Σ qty × rate + adjustment. Balance = total − payments (negative = refund due).
create view public.order_totals
with (security_invoker = true)
as
select
  o.id as order_id,
  coalesce(i.items_paise, 0)::integer as items_paise,
  o.adjustment_paise,
  (coalesce(i.items_paise, 0) + o.adjustment_paise)::integer as total_paise,
  coalesce(p.paid_paise, 0)::integer as paid_paise,
  (coalesce(i.items_paise, 0) + o.adjustment_paise - coalesce(p.paid_paise, 0))::integer as balance_paise
from public.orders o
left join lateral (
  select sum(oi.qty::bigint * oi.rate_paise) as items_paise
  from public.order_items oi
  where oi.order_id = o.id
) i on true
left join lateral (
  select sum(pm.amount_paise::bigint) as paid_paise
  from public.payments pm
  where pm.order_id = o.id
) p on true;

grant execute on function public.next_slip_no() to authenticated, service_role;
grant execute on function public.create_order(uuid, uuid, date, date, integer, text, jsonb, integer, public.payment_method)
  to authenticated, service_role;
grant execute on function public.update_order(uuid, date, date, integer, text, jsonb) to authenticated, service_role;
grant execute on function public.set_order_status(uuid, public.order_status) to authenticated, service_role;
grant execute on function public.mark_item_delivered(uuid, boolean) to authenticated, service_role;
grant execute on function public.add_payment(uuid, integer, public.payment_method, date, text) to authenticated, service_role;
grant execute on function public.delete_payment(uuid) to authenticated, service_role;
grant execute on function public.set_slip_start(integer) to authenticated, service_role;
grant select on public.order_totals to authenticated, service_role;
