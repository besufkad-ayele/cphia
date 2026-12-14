begin;
create table if not exists public.alert_coordination (
 key text primary key,
 value jsonb not null check (value->>'kind' in ('notice','duty','position')),
 expires_at timestamptz
);
alter table public.alert_coordination enable row level security;
revoke all on public.alert_coordination from public, anon, authenticated;
grant select,insert,update,delete on public.alert_coordination to service_role;
create index if not exists alert_expiry on public.alert_coordination(expires_at) where expires_at is not null;
commit;
