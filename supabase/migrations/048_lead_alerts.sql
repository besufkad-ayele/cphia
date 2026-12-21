-- Numbered 048 so it does not clash with 040-047 on the dev/teddy branch.
-- Team leads receive their volunteers' alerts. Without the Alert Center permission a
-- volunteer's alert skips the team's supervisor and captain and goes straight to management.
-- Accounts keep their own copy of a role's permissions, so update both.
update public.ops_roles
set permissions = array(select distinct unnest(permissions || array['alerts', 'alerts.view']))
where key in ('supervisor', 'co_supervisor', 'zone_captain', 'co_zone_captain');

update public.admins
set permissions = array(select distinct unnest(permissions || array['alerts', 'alerts.view']))
where role_key in ('supervisor', 'co_supervisor', 'zone_captain', 'co_zone_captain');
