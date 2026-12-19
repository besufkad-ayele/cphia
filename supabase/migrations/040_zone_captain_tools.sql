-- CPHIA leadership desk, after 033–037 and the leadership app update.
-- Run once as the database administrator in the intended environment.
-- Only the built-in zone_captain role. No global management or export grants.
begin;
do $$
declare
  tools constant text[] := array['floor','floor.view','floor.locations','floor.request','alerts','alerts.view'];
begin
  if to_regclass('public.leadership_scope') is null or
     to_regclass('public.alert_responders') is null then
    raise exception 'Check the alert and leadership migrations before enabling captain tools.';
  end if;
  if not exists (select 1 from public.ops_roles where key='zone_captain'
      and (permissions @> array['teams.view'] or
        ('teams'=any(permissions) and not exists
          (select 1 from unnest(permissions) p where p like 'teams.%')))) then
    raise exception 'The Zone captain role needs roster access first. Check Teams / View teams.';
  end if;

  -- Preserve custom permissions, including the existing order, on both the
  -- template for future logins and the stored permissions of existing accounts.
  update public.ops_roles r
    set permissions=r.permissions || array(
      select p from unnest(tools) p where not (p=any(r.permissions)))
    where r.key='zone_captain' and not (r.permissions @> tools);

  update public.admins a
    set permissions=a.permissions || array(
      select p from unnest(tools) p where not (p=any(a.permissions)))
    where a.role_key='zone_captain' and a.role='admin' and a.status='active'
      and (a.permissions @> array['teams.view'] or
        ('teams'=any(a.permissions) and not exists
          (select 1 from unnest(a.permissions) p where p like 'teams.%')))
      and not (a.permissions @> tools)
      -- A designated emergency duty changes which inbox the person receives.
      and not exists (select 1 from public.alert_responders d where d.admin_id=a.id);
end $$;
commit;

-- Aggregate verification only. No names, contact details or coordinates.
select count(*) as active_captains,
  count(*) filter (where permissions @> array['floor.locations','floor.request','alerts.view']) as tools_granted,
  count(*) filter (where exists (select 1 from public.leadership_scope l where l.admin_id=a.id)) as with_assignments
from public.admins a where a.role_key='zone_captain' and a.role='admin' and a.status='active';
