-- Apply after 045. Messages that follow the chain of command: admins to an event or teams,
-- supervisors to their captains and volunteers, captains to their own volunteers.
-- Recipients are fixed when the message is sent. Read receipts are per person.
begin;
create table if not exists public.team_messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid references public.admins(id) on delete set null,
  sender_name text not null,
  sender_role text not null,
  audience jsonb not null,
  body text not null check (length(body) between 1 and 1000),
  recipients integer not null default 0 check (recipients >= 0),
  created_at timestamptz not null default now()
);
create table if not exists public.team_message_recipients (
  message_id uuid not null references public.team_messages(id) on delete cascade,
  -- 'v:' + registration id for volunteers, 'a:' + admin id for captains and supervisors.
  person text not null check (person ~ '^[va]:[0-9a-f-]{36}$'),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (message_id, person)
);
create index if not exists team_messages_sender on public.team_messages (sender, created_at desc);
create index if not exists team_message_inbox on public.team_message_recipients (person, created_at desc);

alter table public.team_messages enable row level security;
alter table public.team_message_recipients enable row level security;
revoke all on public.team_messages, public.team_message_recipients from public, anon, authenticated;
grant select, insert, delete on public.team_messages to service_role;
grant select, insert, update (read_at) on public.team_message_recipients to service_role;

-- Read receipts for a sender's own list: how many received and how many have seen each message.
create or replace function public.team_message_reads(p_ids uuid[])
returns table (message_id uuid, total bigint, seen bigint)
language sql stable security invoker set search_path = public, pg_temp as $$
  select r.message_id, count(*), count(r.read_at)
  from team_message_recipients r
  where r.message_id = any(p_ids)
  group by r.message_id
$$;
revoke all on function public.team_message_reads(uuid[]) from public, anon, authenticated;
grant execute on function public.team_message_reads(uuid[]) to service_role;
commit;
