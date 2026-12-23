-- Most Popular Science Union leaderboard (/esper/inter/mpsu).
-- The program on the society's PC writes the scores here and picks up admin actions.
-- Run in the ESPER Supabase project. Safe to run again.
begin;

create table if not exists public.mpsu_state (
  key text primary key, -- 'public' scores, 'admin' page data, 'pc' last sign of life and PIN check value
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.mpsu_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists mpsu_state_touch on public.mpsu_state;
create trigger mpsu_state_touch before insert or update on public.mpsu_state
  for each row execute function public.mpsu_touch();

create table if not exists public.mpsu_commands (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  method text not null check (method in ('POST', 'PATCH')),
  path text not null,
  body jsonb not null default '{}',
  status text not null default 'new' check (status in ('new', 'running', 'done', 'expired')),
  result jsonb
);
create index if not exists mpsu_commands_new on public.mpsu_commands (created_at) where status = 'new';

create table if not exists public.mpsu_login_attempts (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  ip_hash text not null
);
create index if not exists mpsu_login_attempts_at on public.mpsu_login_attempts (created_at);

-- No policies: only the server (service role key) can read or write.
alter table public.mpsu_state enable row level security;
alter table public.mpsu_commands enable row level security;
alter table public.mpsu_login_attempts enable row level security;
revoke all on public.mpsu_state, public.mpsu_commands, public.mpsu_login_attempts from anon, authenticated;
grant all on public.mpsu_state, public.mpsu_commands, public.mpsu_login_attempts to service_role;

commit;
