-- T-shirt early price: only for orders paid now by bank, and only those use up the early shirts.
-- Run in the ESPER Supabase project after 20261227000000. Safe to run again. No saved order changes.
begin;

create or replace function public.place_tshirt_order(
  p_request uuid, p_name text, p_admission text, p_grade integer, p_class text, p_phone text, p_size text,
  p_pay_now boolean, p_slip text, p_expected integer, p_early_price integer, p_early_count integer, p_price integer
) returns jsonb language plpgsql set search_path = '' as $$
declare
  o public.tshirt_orders;
  cost integer;
begin
  perform pg_advisory_xact_lock(hashtext('tshirt_orders'));
  select * into o from public.tshirt_orders where request_id = p_request;
  if found then return jsonb_build_object('order_no', o.order_no, 'price', o.price, 'repeated', true); end if;
  select case when p_pay_now and count(*) < p_early_count then p_early_price else p_price end into cost
    from public.tshirt_orders where pay_now and status <> 'cancelled';
  if cost <> p_expected then return jsonb_build_object('price_now', cost); end if;
  insert into public.tshirt_orders (order_no, full_name, admission_no, grade, class, phone, size, price, pay_now, slip_path, request_id)
    select coalesce(max(order_no), 0) + 1, p_name, p_admission, p_grade, p_class, p_phone, p_size, cost, p_pay_now, p_slip, p_request
    from public.tshirt_orders
    returning * into o;
  return jsonb_build_object('order_no', o.order_no, 'price', o.price);
end $$;
revoke all on function public.place_tshirt_order from public, anon, authenticated;
grant execute on function public.place_tshirt_order to service_role;

commit;
