-- T-shirt pre-orders (/tshirt). Run in the ESPER Supabase project. Safe to run again.
-- Only adds new things: no existing table is touched.
begin;

create table if not exists public.tshirt_orders (
  order_no integer primary key,
  created_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'paid', 'given', 'cancelled')),
  full_name text not null,
  admission_no text not null,
  grade smallint not null check (grade between 6 and 13),
  class text not null,
  phone text not null,
  size text not null,
  price integer not null check (price > 0),
  pay_now boolean not null,
  slip_path text, -- file in the private bucket tshirt-slips
  request_id uuid not null unique -- the same form sent twice gives one order
);

-- No policies: only the server (service role key) can read or write.
alter table public.tshirt_orders enable row level security;
revoke all on public.tshirt_orders from anon, authenticated;
grant all on public.tshirt_orders to service_role;

-- Gives the next number and the right price, one order at a time, so the early price
-- can never go to more people than planned. Cancelled orders are not counted.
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
  select case when count(*) < p_early_count then p_early_price else p_price end into cost
    from public.tshirt_orders where status <> 'cancelled';
  if cost <> p_expected then return jsonb_build_object('price_now', cost); end if;
  insert into public.tshirt_orders (order_no, full_name, admission_no, grade, class, phone, size, price, pay_now, slip_path, request_id)
    select coalesce(max(order_no), 0) + 1, p_name, p_admission, p_grade, p_class, p_phone, p_size, cost, p_pay_now, p_slip, p_request
    from public.tshirt_orders
    returning * into o;
  return jsonb_build_object('order_no', o.order_no, 'price', o.price);
end $$;
revoke all on function public.place_tshirt_order from public, anon, authenticated;
grant execute on function public.place_tshirt_order to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tshirt-slips', 'tshirt-slips', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

commit;
