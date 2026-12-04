-- Read models: per-person order list, customer search and the due-delivery list.

-- One row per person per order (a person with two pieces on a slip appears once).
create view public.person_orders
with (security_invoker = true)
as
select
  po.person_id,
  o.id as order_id,
  o.slip_no,
  o.booking_date,
  o.delivery_date,
  o.status,
  t.total_paise,
  t.paid_paise,
  t.balance_paise
from (select distinct oi.person_id, oi.order_id from public.order_items oi) po
join public.orders o on o.id = po.order_id
join public.order_totals t on t.order_id = o.id;

-- Live search for the home screen.
--   p_kind 'digits': part of the mobile or second mobile, or an exact slip number
--                    (which returns the people on that slip).
--   p_kind 'text':   part of the name, case-insensitive; % _ and \ are plain characters.
-- Order: exact matches, then prefix matches, then the rest; within each, the most
-- recent order first, then name. Archived people are left out. Cancelled orders do
-- not count as the "last order".
create or replace function public.search_customers(p_kind text, p_value text, p_limit integer default 8)
returns table (
  person_id uuid,
  account_id uuid,
  name text,
  mobile text,
  alt_mobile text,
  customer_no integer,
  last_slip_no integer,
  last_order_date date
)
language sql
stable
security invoker
set search_path = ''
as $$
  with term as (
    select
      p_kind as kind,
      case
        when p_kind = 'digits' then regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g')
        else btrim(coalesce(p_value, ''))
      end as v
  ),
  q as (
    select
      t.kind,
      t.v,
      replace(replace(replace(t.v, '\', '\\'), '%', '\%'), '_', '\_') as esc,
      case when t.kind = 'digits' and t.v ~ '^[0-9]{1,9}$' then t.v::integer end as slip
    from term t
  ),
  slip_people as (
    select distinct oi.person_id
    from q
    join public.orders o on o.slip_no = q.slip
    join public.order_items oi on oi.order_id = o.id
  ),
  hits as (
    select
      p.id as person_id,
      case
        when q.kind = 'digits' then
          case
            when a.mobile = q.v or a.alt_mobile = q.v or p.id in (select sp.person_id from slip_people sp) then 0
            when a.mobile like q.v || '%' or a.alt_mobile like q.v || '%' then 1
            else 2
          end
        else
          case
            when lower(p.name) = lower(q.v) then 0
            when p.name ilike q.esc || '%' escape '\' then 1
            else 2
          end
      end as rank
    from q
    join public.people p on p.archived_at is null
    join public.accounts a on a.id = p.account_id
    where q.v <> ''
      and (
        (q.kind = 'digits' and (
          a.mobile like '%' || q.v || '%'
          or a.alt_mobile like '%' || q.v || '%'
          or p.id in (select sp.person_id from slip_people sp)
        ))
        or (q.kind = 'text' and p.name ilike '%' || q.esc || '%' escape '\')
      )
  )
  select
    h.person_id,
    p.account_id,
    p.name,
    a.mobile,
    a.alt_mobile,
    p.customer_no,
    lo.slip_no,
    lo.booking_date
  from hits h
  join public.people p on p.id = h.person_id
  join public.accounts a on a.id = p.account_id
  left join lateral (
    select po.slip_no, po.booking_date
    from public.person_orders po
    where po.person_id = h.person_id
      and po.status <> 'cancelled'
    order by po.booking_date desc, po.slip_no desc
    limit 1
  ) lo on true
  order by h.rank, lo.booking_date desc nulls last, p.name, p.customer_no
  limit least(greatest(coalesce(p_limit, 8), 1), 50);
$$;

-- Open orders (booked or ready), soonest delivery first, with what is still due.
create view public.due_orders
with (security_invoker = true)
as
select
  o.id as order_id,
  o.slip_no,
  o.account_id,
  a.mobile,
  (
    select array_agg(distinct p.name order by p.name)
    from public.order_items oi
    join public.people p on p.id = oi.person_id
    where oi.order_id = o.id
  ) as names,
  o.delivery_date,
  o.status,
  t.balance_paise
from public.orders o
join public.accounts a on a.id = o.account_id
join public.order_totals t on t.order_id = o.id
where o.status in ('booked', 'ready')
order by o.delivery_date, o.slip_no;

grant select on public.person_orders to authenticated, service_role;
grant select on public.due_orders to authenticated, service_role;
grant execute on function public.search_customers(text, text, integer) to authenticated, service_role;
