-- Row Level Security: only shop members can read or change anything.
--
-- In v1 the only role with access is 'owner'. A read-only 'karigar' role, when
-- added, gets its own SELECT policies on the tables it may see; these
-- policies stay as they are.

create or replace function public.is_shop_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shop_members
    where user_id = (select auth.uid())
      and role = 'owner'
  );
$$;

-- Nothing in the public schema is for signed-out visitors (the anon key is in the browser).
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.is_shop_member() to authenticated, service_role;

-- Sequences are only advanced by defaults and functions; nobody sets them directly.
revoke all on sequence public.customer_no_seq, public.slip_no_seq from authenticated;
grant usage, select on sequence public.customer_no_seq, public.slip_no_seq to authenticated;

alter table public.shop_settings enable row level security;
alter table public.shop_members enable row level security;
alter table public.accounts enable row level security;
alter table public.people enable row level security;
alter table public.garment_types enable row level security;
alter table public.measurement_fields enable row level security;
alter table public.orders enable row level security;
alter table public.measurement_sets enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.payment_audit enable row level security;
alter table public.backup_runs enable row level security;

create policy "Shop members have full access" on public.shop_settings
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.accounts
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.people
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.garment_types
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.measurement_fields
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.orders
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.measurement_sets
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.order_items
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.payments
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.payment_audit
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));
create policy "Shop members have full access" on public.backup_runs
  for all to authenticated using ((select public.is_shop_member())) with check ((select public.is_shop_member()));

-- Membership is managed by the developer (SQL / service role). Users can only see their own row.
create policy "Users can see their own membership" on public.shop_members
  for select to authenticated using (user_id = (select auth.uid()));
