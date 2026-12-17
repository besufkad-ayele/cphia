'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/app/lib/admin/messages';
import { Button } from '@/components/ui/button';
import { controlClass } from '@/components/admin/console';

type Placement = { id: string; captain_lead_id: string | null; cover_lead_id: string | null; cover_until: string | null };
type Change = { id: number; member_id: string; actor_id: string | null; changed_at: string;
  previous_lead: string | null; next_lead: string | null; previous_cover: string | null;
  next_cover: string | null; cover_until: string | null };
type Data = { roster: Placement[]; history: Change[] };
type Option = { id: string; name: string };

export function CaptainAssignments({ team, members, leads, admins }: {
  team: string; members: Option[]; leads: Option[]; admins: Option[];
}) {
  const url = '/api/admin/teams/' + team + '/assignments';
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [selected, select] = useState<string[]>([]);
  const [lead, choose] = useState('');
  const [until, expires] = useState('');
  const [busy, saving] = useState(false);
  const [version, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    adminFetch<Data>(url, { signal: controller.signal }).then(setData).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [url, version]);
  const name = (id: string | null) => id ? leads.find(l => l.id === id)?.name || 'Former captain' : 'Unassigned';
  const roster = new Map(data?.roster.map(p => [p.id, p]));
  async function save() {
    saving(true);
    setError('');
    try {
      await adminFetch(url, { method: 'POST', body: JSON.stringify({
        members: selected, lead: lead || null, until: until ? new Date(until).toISOString() : null,
      }) });
      select([]);
      expires('');
      setData(undefined);
      refresh(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save.'); }
    finally { saving(false); }
  }
  return <details className="rounded-xl border border-white/10 p-4 text-sm">
    <summary className="cursor-pointer font-semibold">Captain assignments &amp; history</summary>
    <p className="my-3 text-zinc-400">Supervisors oversee this space. Captains see only the volunteers assigned here. A permanent change ends temporary cover.</p>
    {error && <p role="alert" className="text-rose-300">{error}</p>}
    {data && <>
      <label className="flex items-center gap-2 py-2"><input type="checkbox" checked={!!members.length && selected.length === members.length}
        onChange={e => select(e.target.checked ? members.map(m => m.id) : [])} /> Select all ({members.length})</label>
      <div className="max-h-64 overflow-auto">
        {members.map(m => {
          const p = roster.get(m.id);
          return <label key={m.id} className="flex items-center gap-3 border-t border-white/10 py-2">
            <input type="checkbox" checked={selected.includes(m.id)}
              onChange={e => select(e.target.checked ? [...selected,m.id] : selected.filter(id => id !== m.id))} />
            <span>{m.name}<small className="block text-zinc-400">{name(p?.captain_lead_id ?? null)}
              {p?.cover_lead_id && p.cover_until && ' · Cover by ' + name(p.cover_lead_id) + ' until ' + new Date(p.cover_until).toLocaleString()}</small></span>
          </label>;
        })}
      </div>
      {!leads.length && <p className="py-2 text-amber-200">Add a zone captain with an active captain account to this space first.</p>}
      <label className="mt-3 block">Assign or transfer to
        <select className={controlClass} value={lead} onChange={e => { choose(e.target.value); expires(''); }}>
          <option value="">Remove captain assignment</option>
          {leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      {lead && <label className="mt-3 block">Temporary cover until (local time, optional)
        <input className={controlClass} type="datetime-local" value={until} onChange={e => expires(e.target.value)} />
      </label>}
      <Button className="my-3" disabled={busy || !selected.length} onClick={() => {
        if (window.confirm((until ? 'Set temporary cover' : lead ? 'Change captain' : 'Remove assignment') + ' for ' + selected.length + ' volunteers?')) void save();
      }}>{busy ? 'Saving…' : 'Apply to selected (' + selected.length + ')'}</Button>
      <details><summary className="cursor-pointer">Recent changes</summary>
        {data.history.map(h => <p className="border-t border-white/10 py-2" key={h.id}>
          {members.find(m => m.id === h.member_id)?.name || 'Former member'} · {name(h.previous_lead)} → {name(h.next_lead)}
          {h.next_cover && h.cover_until ? ' · Cover by ' + name(h.next_cover) + ' until ' + new Date(h.cover_until).toLocaleString() : h.previous_cover ? ' · Cover removed' : ''}
          <small className="block">{new Date(h.changed_at).toLocaleString()} · {admins.find(a => a.id === h.actor_id)?.name || (h.actor_id ? 'Former admin' : 'Roster change')}</small>
        </p>)}
        {!data.history.length && <p>No changes yet.</p>}
      </details>
    </>}
  </details>;
}
