-- T-shirt orders: marks the ones that will be paid at school when the shirt is collected.
-- Run in the ESPER Supabase project after 20261227010000. Safe to run again. No saved order changes.
alter table public.tshirt_orders add column if not exists pay_at_school boolean not null default false;
