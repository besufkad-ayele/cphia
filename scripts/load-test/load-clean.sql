-- Removes the load test data from the LOCAL TEST database. Tracking entries for these
-- people leave the live store on the next roster sync.
\set ON_ERROR_STOP on
begin;
delete from public.ops_teams where id = '00000000-0000-4000-c000-0000000000ff';
delete from public.registrations where registration_id like 'TEST-L%';
delete from public.tracking_entries where kind = 'zone' and key = 'test-load-aicc';
update public.tracking_revision set revision = gen_random_uuid() where singleton;
commit;
select 'Load test data removed' as result;
