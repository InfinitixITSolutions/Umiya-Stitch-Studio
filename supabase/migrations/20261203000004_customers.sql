-- Customers: accounts (mobile numbers), family members and their measurements.
--
-- Every function runs as the caller (security invoker), so Row Level Security
-- still applies inside it. Errors are raised as short codes that the app turns
-- into messages: bad_mobile, bad_alt_mobile, name_required, mobile_exists
-- (detail = existing account id), account_not_found, person_not_found,
-- no_values, unknown_field, bad_value (detail = field id).

-- Is a stored measurement value well formed for its field type?
--   number → {"v": 39.5, "loose": false}  (0 < v < 200, quarter steps)
--   text   → {"t": "..."}
--   choice → {"c": "..."}
create or replace function public.measurement_value_ok(p_type public.field_type, p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value is null or jsonb_typeof(p_value) <> 'object' then false
    when p_type = 'number' then
      case
        when jsonb_typeof(p_value -> 'v') is distinct from 'number' then false
        when coalesce(jsonb_typeof(p_value -> 'loose'), 'boolean') <> 'boolean' then false
        else (p_value ->> 'v')::numeric > 0
          and (p_value ->> 'v')::numeric < 200
          and mod((p_value ->> 'v')::numeric * 4, 1) = 0
      end
    when p_type = 'text' then
      coalesce(jsonb_typeof(p_value -> 't') = 'string' and btrim(p_value ->> 't') <> '', false)
    when p_type = 'choice' then
      coalesce(jsonb_typeof(p_value -> 'c') = 'string' and btrim(p_value ->> 'c') <> '', false)
    else false
  end;
$$;

-- New customer: a new mobile number with its first person.
create or replace function public.create_customer(p_mobile text, p_name text, p_alt_mobile text default null)
returns table (account_id uuid, person_id uuid, customer_no integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account_id uuid;
  v_existing uuid;
  v_alt text := nullif(btrim(coalesce(p_alt_mobile, '')), '');
  v_name text := btrim(coalesce(p_name, ''));
begin
  if p_mobile is null or p_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'bad_mobile' using errcode = 'P0001';
  end if;
  if v_alt is not null and v_alt !~ '^[6-9][0-9]{9}$' then
    raise exception 'bad_alt_mobile' using errcode = 'P0001';
  end if;
  if v_alt = p_mobile then
    v_alt := null;
  end if;
  if v_name = '' then
    raise exception 'name_required' using errcode = 'P0001';
  end if;

  insert into public.accounts as a (mobile, alt_mobile)
  values (p_mobile, v_alt)
  on conflict (mobile) do nothing
  returning a.id into v_account_id;

  if v_account_id is null then
    select a.id into v_existing from public.accounts a where a.mobile = p_mobile;
    raise exception 'mobile_exists' using errcode = 'P0001', detail = coalesce(v_existing::text, '');
  end if;

  return query
  insert into public.people as p (account_id, name)
  values (v_account_id, v_name)
  returning p.account_id, p.id, p.customer_no;
end;
$$;

-- Another family member on an existing mobile number.
create or replace function public.add_person(p_account_id uuid, p_name text)
returns table (person_id uuid, customer_no integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_name = '' then
    raise exception 'name_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_account_id) then
    raise exception 'account_not_found' using errcode = 'P0001';
  end if;

  return query
  insert into public.people as p (account_id, name)
  values (p_account_id, v_name)
  returning p.id, p.customer_no;
end;
$$;

-- Saves a new measurement set (history is kept; the newest set is current).
create or replace function public.save_measurements(
  p_person_id uuid,
  p_garment_type_id uuid,
  p_values jsonb,
  p_order_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_key text;
  v_type public.field_type;
begin
  if p_values is null or jsonb_typeof(p_values) <> 'object' or p_values = '{}'::jsonb then
    raise exception 'no_values' using errcode = 'P0001';
  end if;

  for v_key in select jsonb_object_keys(p_values) loop
    select f.field_type into v_type
    from public.measurement_fields f
    where f.garment_type_id = p_garment_type_id
      and f.id::text = v_key;
    if not found then
      raise exception 'unknown_field' using errcode = 'P0001', detail = v_key;
    end if;
    if not coalesce(public.measurement_value_ok(v_type, p_values -> v_key), false) then
      raise exception 'bad_value' using errcode = 'P0001', detail = v_key;
    end if;
  end loop;

  insert into public.measurement_sets as ms (person_id, garment_type_id, "values", order_id)
  values (p_person_id, p_garment_type_id, p_values, p_order_id)
  returning ms.id into v_id;

  return v_id;
end;
$$;

-- Moves a person to another mobile number (e.g. a son gets his own phone).
-- Creates the account when the number is new. Returns the target account id.
create or replace function public.move_person(p_person_id uuid, p_target_mobile text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_target uuid;
begin
  if p_target_mobile is null or p_target_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'bad_mobile' using errcode = 'P0001';
  end if;

  select a.id into v_target from public.accounts a where a.mobile = p_target_mobile;
  if v_target is null then
    insert into public.accounts as a (mobile)
    values (p_target_mobile)
    on conflict (mobile) do nothing
    returning a.id into v_target;
    if v_target is null then
      select a.id into v_target from public.accounts a where a.mobile = p_target_mobile;
    end if;
  end if;

  update public.people p set account_id = v_target where p.id = p_person_id;
  if not found then
    raise exception 'person_not_found' using errcode = 'P0001';
  end if;

  return v_target;
end;
$$;

-- The newest measurement set per person and garment.
create view public.person_current_measurements
with (security_invoker = true)
as
select distinct on (ms.person_id, ms.garment_type_id)
  ms.person_id,
  ms.garment_type_id,
  ms.id as measurement_set_id,
  ms."values",
  ms.taken_at
from public.measurement_sets ms
order by ms.person_id, ms.garment_type_id, ms.taken_at desc, ms.id desc;

grant execute on function public.measurement_value_ok(public.field_type, jsonb) to authenticated, service_role;
grant execute on function public.create_customer(text, text, text) to authenticated, service_role;
grant execute on function public.add_person(uuid, text) to authenticated, service_role;
grant execute on function public.save_measurements(uuid, uuid, jsonb, uuid) to authenticated, service_role;
grant execute on function public.move_person(uuid, text) to authenticated, service_role;
grant select on public.person_current_measurements to authenticated, service_role;
