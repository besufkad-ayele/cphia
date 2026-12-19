import { getSupabaseAdmin } from '../supabase/server';
import { cleanPermissions } from '../admin/permissions';
import { TEAM_SCOPED_ROLE_KEYS } from '../admin/team-scope';
import { deliver } from './notify';
import type { ZoneChange } from './model';
import type { ZoneNotice } from './zone-actions';

const maxRecipients = 50;

/** Active operational spaces an account may place zones in. Live mode only. */
export async function activeSpaces(teams: string[] | null) {
  if (teams && !teams.length) return [];
  let q = getSupabaseAdmin().from('ops_teams').select('id,name').eq('status', 'active');
  if (teams) q = q.in('id', teams);
  const { data, error } = await q.order('name').limit(1000);
  if (error) throw Error('Space lookup failed');
  return (data ?? []) as { id: string; name: string }[];
}

/** Permanent zone history from migration 041. Null when the table is not available yet. */
export async function zoneHistory(): Promise<ZoneChange[] | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('tracking_zone_history')
    .select('action,actor,changed_at,before,after')
    .order('changed_at', { ascending: false })
    .limit(500);
  if (error || !data) return null;
  return data.map((r) => ({
    action: r.action,
    actor: r.actor,
    at: Date.parse(r.changed_at),
    before: r.before ?? undefined,
    after: r.after ?? undefined,
  }));
}

async function people(notice: ZoneNotice): Promise<{ person: string; lead: boolean }[]> {
  const db = getSupabaseAdmin();
  if (notice.to === 'person') return [{ person: notice.person, lead: true }];
  if (notice.to === 'supervisors') {
    const team = await db
      .from('ops_teams')
      .select('supervisor_admin_id,co_supervisor_admin_id')
      .eq('id', notice.team)
      .eq('status', 'active')
      .maybeSingle();
    if (team.error || !team.data) return [];
    const ids = [team.data.supervisor_admin_id, team.data.co_supervisor_admin_id].filter(Boolean) as string[];
    if (!ids.length) return [];
    const leads = await db
      .from('admins')
      .select('id')
      .eq('status', 'active')
      .eq('role', 'admin')
      .in('role_key', ['supervisor', 'co_supervisor'])
      .in('id', ids);
    return (leads.data ?? []).map((a) => ({ person: 'a:' + a.id, lead: true }));
  }
  const admins = await db.from('admins').select('id,role,role_key,permissions').eq('status', 'active').limit(500);
  return (admins.data ?? [])
    .filter((a) => {
      if (a.role === 'super_admin') return true;
      if (TEAM_SCOPED_ROLE_KEYS.has(a.role_key || '')) return false;
      const p = cleanPermissions(a.permissions) as string[];
      return ['floor', 'floor.locations', 'floor.zones'].every((k) => p.includes(k));
    })
    .map((a) => ({ person: 'a:' + a.id, lead: false }));
}

/**
 * Telegram and web push, through the existing reserved delivery. Nothing is sent unless the
 * person linked a channel and the server has TRACKING_BOT_TOKEN or the VAPID keys set.
 * Messages carry no names, places or coordinates.
 */
export async function sendZoneNotices(notices: ZoneNotice[], actor: string) {
  for (const notice of notices) {
    try {
      const list = (await people(notice)).filter((p) => p.person !== actor).slice(0, maxRecipients);
      for (const p of list)
        await deliver(
          { person: p.person, id: notice.id + ':' + p.person, text: notice.text },
          p.lead ? '/leadership?tab=map' : '/admin/floor?tab=map',
        ).catch(() => undefined);
    } catch {
      // Notifications are best effort. The in-app count still shows the waiting proposal.
    }
  }
}
