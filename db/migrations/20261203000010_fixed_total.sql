-- One total for the whole order.
--
-- A shop can price each item (qty × rate, the original way) or, with shop_settings.pricing_mode
-- = 'total', give an order a single amount. That amount is orders.fixed_total_paise; when it is
-- set it is what the order costs, and the items' rates and the discount/extra are not used.
-- Orders that have none (every order so far) add up as before.
--
-- New error code: bad_total (a negative fixed total).

alter table public.orders
  add column fixed_total_paise integer check (fixed_total_paise is null or fixed_total_paise >= 0);

alter table public.shop_settings
  add column pricing_mode text not null default 'item' check (pricing_mode in ('item', 'total'));

-- Total = the fixed total, or Σ qty × rate + adjustment. Balance = total − payments (negative = refund due).
-- Same columns as before, so everything that reads this view keeps working.
create or replace view public.order_totals
with (security_invoker = true)
as
select
  o.id as order_id,
  coalesce(i.items_paise, 0)::integer as items_paise,
  o.adjustment_paise,
  coalesce(o.fixed_total_paise, coalesce(i.items_paise, 0) + o.adjustment_paise)::integer as total_paise,
  coalesce(p.paid_paise, 0)::integer as paid_paise,
  (coalesce(o.fixed_total_paise, coalesce(i.items_paise, 0) + o.adjustment_paise) - coalesce(p.paid_paise, 0))::integer as balance_paise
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

-- The two functions gain a last argument; the old signatures go so a call is never ambiguous.
-- update_order's has no default on purpose: null there means "this order is priced item by item", so a
-- caller that predates one-total orders and leaves it out must fail, not clear the total of an order it edits.
-- create_order's defaults to null: leaving it out books a normal, item-priced order.
drop function public.create_order(uuid, uuid, date, date, integer, text, jsonb, integer, public.payment_method);
drop function public.update_order(uuid, date, date, integer, text, jsonb);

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
  p_fixed_total_paise integer default null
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
  if p_fixed_total_paise < 0 then
    raise exception 'bad_total' using errcode = 'P0001';
  end if;

  insert into public.orders as o
    (slip_no, client_ref, account_id, booking_date, delivery_date, adjustment_paise, fixed_total_paise, notes)
  values (
    nextval('public.slip_no_seq'),
    p_client_ref,
    p_account_id,
    p_booking_date,
    p_delivery_date,
    coalesce(p_adjustment_paise, 0),
    p_fixed_total_paise,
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

create or replace function public.update_order(
  p_order_id uuid,
  p_booking_date date,
  p_delivery_date date,
  p_adjustment_paise integer,
  p_notes text,
  p_items jsonb,
  p_fixed_total_paise integer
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
  if p_fixed_total_paise < 0 then
    raise exception 'bad_total' using errcode = 'P0001';
  end if;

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
