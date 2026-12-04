-- Settings: garments and their measurement fields, and the order they show in.
--
-- Shop details, the print/share switches, renaming and archiving are plain row
-- updates under Row Level Security; what needs a rule lives here. Every function
-- runs as the caller (security invoker). Errors are short codes that the app turns
-- into messages: name_required, name_taken, garment_not_found, label_required,
-- label_taken, choices_required, field_not_found, type_in_use, bad_order.

-- One garment in use per name, and one field in use per label within a garment
-- (archived ones free the name again).
create unique index garment_types_active_name_key
  on public.garment_types (lower(btrim(name)))
  where archived_at is null;

create unique index measurement_fields_active_label_key
  on public.measurement_fields (garment_type_id, lower(btrim(label)))
  where archived_at is null;

-- Options of a choice field: trimmed, blanks and repeats (any case) left out, in the order given.
create or replace function private.clean_choices(p_choices text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(t.choice order by t.position), '{}')
  from (
    select distinct on (lower(btrim(u.choice))) btrim(u.choice) as choice, u.position
    from unnest(p_choices) with ordinality as u (choice, position)
    where btrim(coalesce(u.choice, '')) <> ''
    order by lower(btrim(u.choice)), u.position
  ) t;
$$;

-- A new garment, at the end of the list.
create or replace function public.add_garment(p_name text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if v_name = '' then
    raise exception 'name_required' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.garment_types g
    where g.archived_at is null and lower(btrim(g.name)) = lower(v_name)
  ) then
    raise exception 'name_taken' using errcode = 'P0001';
  end if;

  insert into public.garment_types (name, sort_order)
  values (v_name, coalesce((select max(g.sort_order) from public.garment_types g), 0) + 1)
  returning id into v_id;
  return v_id;
end;
$$;

-- Checks a field's label and options; returns the options to store (null unless a choice field).
create or replace function private.check_field(
  p_garment_type_id uuid,
  p_field_id uuid,
  p_label text,
  p_type public.field_type,
  p_choices text[]
)
returns text[]
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_label text := btrim(coalesce(p_label, ''));
  v_choices text[] := private.clean_choices(p_choices);
begin
  if v_label = '' then
    raise exception 'label_required' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.measurement_fields f
    where f.garment_type_id = p_garment_type_id
      and f.archived_at is null
      and f.id is distinct from p_field_id
      and lower(btrim(f.label)) = lower(v_label)
  ) then
    raise exception 'label_taken' using errcode = 'P0001';
  end if;
  if p_type = 'choice' and cardinality(v_choices) = 0 then
    raise exception 'choices_required' using errcode = 'P0001';
  end if;
  return case when p_type = 'choice' then v_choices end;
end;
$$;

-- A new measurement field, at the end of the garment's fields.
create or replace function public.add_field(
  p_garment_type_id uuid,
  p_label text,
  p_type public.field_type,
  p_choices text[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_choices text[];
  v_id uuid;
begin
  perform 1 from public.garment_types g where g.id = p_garment_type_id;
  if not found then
    raise exception 'garment_not_found' using errcode = 'P0001';
  end if;
  v_choices := private.check_field(p_garment_type_id, null, p_label, p_type, p_choices);

  insert into public.measurement_fields (garment_type_id, label, field_type, choices, sort_order)
  values (
    p_garment_type_id,
    btrim(p_label),
    coalesce(p_type, 'number'),
    v_choices,
    coalesce((select max(f.sort_order) from public.measurement_fields f where f.garment_type_id = p_garment_type_id), 0) + 1
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Field ids of a garment that saved measurements use.
create or replace function public.fields_in_use(p_garment_type_id uuid)
returns uuid[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(distinct k.key::uuid), '{}')
  from public.measurement_sets s
  cross join lateral jsonb_object_keys(s.values) as k (key)
  where s.garment_type_id = p_garment_type_id
    and k.key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

-- Renames a field or changes its options. Its type can only change while no saved
-- measurements use it: values of the old type would no longer show.
create or replace function public.update_field(
  p_field_id uuid,
  p_label text,
  p_type public.field_type,
  p_choices text[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_field public.measurement_fields;
  v_choices text[];
begin
  select * into v_field from public.measurement_fields f where f.id = p_field_id for update;
  if not found then
    raise exception 'field_not_found' using errcode = 'P0001';
  end if;
  v_choices := private.check_field(v_field.garment_type_id, p_field_id, p_label, p_type, p_choices);
  if p_type is distinct from v_field.field_type
    and p_field_id = any (public.fields_in_use(v_field.garment_type_id)) then
    raise exception 'type_in_use' using errcode = 'P0001';
  end if;

  update public.measurement_fields f
  set label = btrim(p_label), field_type = p_type, choices = v_choices
  where f.id = p_field_id;
end;
$$;

-- Puts garments in the order given (position in the array). Any not named keep their
-- order after them, so a list that was out of date cannot leave two in one place.
create or replace function public.reorder_garments(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(distinct x) from unnest(p_ids) x) <> cardinality(array_remove(p_ids, null)) then
    raise exception 'bad_order' using errcode = 'P0001';
  end if;

  with listed as (
    select u.id, u.position::integer as position
    from unnest(p_ids) with ordinality as u (id, position)
    where u.id is not null
  ),
  rest as (
    select g.id,
      (select count(*) from listed)::integer + row_number() over (order by g.sort_order, g.name)::integer as position
    from public.garment_types g
    where not exists (select 1 from listed l where l.id = g.id)
  ),
  positions as (
    select id, position from listed
    union all
    select id, position from rest
  )
  update public.garment_types g
  set sort_order = p.position
  from positions p
  where g.id = p.id and g.sort_order is distinct from p.position;
end;
$$;

-- The same for the fields of one garment; ids of other garments' fields are ignored.
create or replace function public.reorder_fields(p_garment_type_id uuid, p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(distinct x) from unnest(p_ids) x) <> cardinality(array_remove(p_ids, null)) then
    raise exception 'bad_order' using errcode = 'P0001';
  end if;

  with listed as (
    select f.id, u.position::integer as position
    from unnest(p_ids) with ordinality as u (id, position)
    join public.measurement_fields f on f.id = u.id and f.garment_type_id = p_garment_type_id
  ),
  rest as (
    select f.id,
      (select count(*) from listed)::integer + row_number() over (order by f.sort_order, f.label)::integer as position
    from public.measurement_fields f
    where f.garment_type_id = p_garment_type_id
      and not exists (select 1 from listed l where l.id = f.id)
  ),
  positions as (
    select id, position from listed
    union all
    select id, position from rest
  )
  update public.measurement_fields f
  set sort_order = p.position
  from positions p
  where f.id = p.id and f.sort_order is distinct from p.position;
end;
$$;

grant execute on function public.add_garment(text) to authenticated, service_role;
grant execute on function public.add_field(uuid, text, public.field_type, text[]) to authenticated, service_role;
grant execute on function public.update_field(uuid, text, public.field_type, text[]) to authenticated, service_role;
grant execute on function public.fields_in_use(uuid) to authenticated, service_role;
grant execute on function public.reorder_garments(uuid[]) to authenticated, service_role;
grant execute on function public.reorder_fields(uuid, uuid[]) to authenticated, service_role;
