-- Deleting an order for good, whatever its status.
--
-- Takes the order, its items, its payments and the copies of deleted payments with it.
-- The customer's saved measurements stay: they only lose the link to the order.
-- The slip number is not used again.
--
-- Error code: order_not_found.
create or replace function public.delete_order(p_order_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- One change at a time on this order.
  perform 1 from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  update public.measurement_sets ms set order_id = null where ms.order_id = p_order_id;
  delete from public.payment_audit pa where pa.order_id = p_order_id;
  delete from public.payments pm where pm.order_id = p_order_id;
  delete from public.order_items oi where oi.order_id = p_order_id;
  delete from public.orders o where o.id = p_order_id;
end;
$$;
