create table if not exists public.login_limits (
  key_hash text primary key, hits integer not null, expires_at timestamptz not null
);
create index if not exists login_limits_expiry on public.login_limits(expires_at);
alter table public.login_limits enable row level security;
revoke all on public.login_limits from public,anon,authenticated;
grant select,insert,update,delete on public.login_limits to service_role;
create or replace function public.reserve_login(p_key text)
returns integer language plpgsql set search_path=pg_catalog,public as $$
declare retry integer;
begin
  delete from public.login_limits where expires_at <= now();
  insert into public.login_limits as l values (p_key,1,now()+interval '60 seconds')
  on conflict(key_hash) do update set hits=least(l.hits+1,11)
  returning case when hits>10 then greatest(1,ceil(extract(epoch from expires_at-now()))::integer) else 0 end into retry;
  return retry;
end $$;
revoke all on function public.reserve_login(text) from public,anon,authenticated;
grant execute on function public.reserve_login(text) to service_role;
