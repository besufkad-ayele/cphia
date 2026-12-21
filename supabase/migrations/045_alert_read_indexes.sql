-- Apply after 044. Indexes only: no table, data or permission changes.
-- Leads' inboxes read alerts by team, and every siren badge reads waiting alerts by status.
begin;
create index if not exists alert_area on public.alert_incidents ((record->'area'->>'id'));
create index if not exists alert_status on public.alert_incidents ((record->>'status'));
create index if not exists alert_newest on public.alert_incidents (created_at desc, id);
commit;
