'use client';

import { useEffect, useMemo, useState } from 'react';
import { adminFetch } from '@/app/lib/admin/messages';
import { Button } from '@/components/ui/button';
import { controlClass } from '@/components/admin/console';

type Placement = { id: string; captain_lead_id: string | null; cover_lead_id: string | null; cover_until: string | null };
type Change = { id: number; member_id: string; actor_id: string | null; changed_at: string;
  previous_lead: string | null; next_lead: string | null; previous_cover: string | null;
  next_cover: string | null; cover_until: string | null };
type Data = { roster: Placement[]; history: Change[] };
type Option = { id: string; name: string };

function isCoverActive(p: Placement | undefined) {
  return Boolean(p?.cover_lead_id && p.cover_until && Date.parse(p.cover_until) > Date.now());
}

function isExpiringSoon(p: Placement | undefined) {
  if (!isCoverActive(p) || !p?.cover_until) return false;
  const remaining = Date.parse(p.cover_until) - Date.now();
  return remaining > 0 && remaining <= 2 * 60 * 60 * 1000;
}

export function CaptainAssignments({ team, members, leads, admins }: {
  team: string; members: Option[]; leads: Option[]; admins: Option[];
}) {
  const url = '/api/admin/teams/' + team + '/assignments';
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [selected, select] = useState<string[]>([]);
  const [lead, choose] = useState('');
  const [until, expires] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, saving] = useState(false);
  const [version, refresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    adminFetch<Data>(url, { signal: controller.signal }).then(setData).catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [url, version]);

  const name = (id: string | null) => id ? leads.find((l) => l.id === id)?.name || 'Former captain' : 'Unassigned';
  const roster = useMemo(() => new Map(data?.roster.map((p) => [p.id, p])), [data?.roster]);

  const stats = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;
    let expiring = 0;
    let covered = 0;
    for (const m of members) {
      const p = roster.get(m.id);
      const activeCover = isCoverActive(p);
      if (activeCover) covered++;
      if (isExpiringSoon(p)) expiring++;
      const effectiveLead = activeCover ? p?.cover_lead_id : p?.captain_lead_id;
      if (!effectiveLead) unassigned++;
      else counts.set(effectiveLead, (counts.get(effectiveLead) ?? 0) + 1);
    }
    return { counts, unassigned, expiring, covered };
  }, [members, roster]);

  const visibleMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q)) return false;
      const p = roster.get(m.id);
      const activeCover = isCoverActive(p);
      const effectiveLead = activeCover ? p?.cover_lead_id : p?.captain_lead_id;
      if (filter === 'unassigned') return !effectiveLead;
      if (filter === 'cover') return activeCover;
      if (filter === 'expiring') return isExpiringSoon(p);
      if (filter !== 'all') return effectiveLead === filter;
      return true;
    });
  }, [members, roster, filter, search]);

  async function save() {
    saving(true);
    setError('');
    try {
      await adminFetch(url, {
        method: 'POST',
        body: JSON.stringify({
          members: selected, lead: lead || null, until: until ? new Date(until).toISOString() : null,
        }),
      });
      select([]);
      expires('');
      setData(undefined);
      refresh((v) => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save.'); }
    finally { saving(false); }
  }

  const allVisibleSelected = visibleMembers.length > 0 && visibleMembers.every((m) => selected.includes(m.id));

  return (
    <details open className="rounded-xl border border-white/10 p-4 text-sm">
      <summary className="cursor-pointer font-semibold">Captain assignments &amp; coverage</summary>
      <div className="my-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-zinc-400">
          Supervisors oversee this space. Captains see only the volunteers assigned here. A permanent change ends temporary cover.
        </p>
        <a
          href={`/api/admin/teams/${team}/export`}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
        >
          Export roster (.xlsx)
        </a>
      </div>

      {error && <p role="alert" className="mb-2 text-rose-300">{error}</p>}

      {data && (
        <>
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-full px-3 py-1 ${filter === 'all' ? 'bg-white/20 text-white' : 'bg-white/5 text-zinc-300'}`}
            >
              All ({members.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter(filter === 'unassigned' ? 'all' : 'unassigned')}
              className={`rounded-full px-3 py-1 ${
                stats.unassigned > 0
                  ? filter === 'unassigned' ? 'bg-amber-500/40 text-amber-100' : 'bg-amber-500/20 text-amber-200'
                  : 'bg-white/5 text-zinc-400'
              }`}
            >
              Unassigned ({stats.unassigned})
            </button>
            {stats.covered > 0 && (
              <button
                type="button"
                onClick={() => setFilter(filter === 'cover' ? 'all' : 'cover')}
                className={`rounded-full px-3 py-1 ${filter === 'cover' ? 'bg-sky-500/40 text-sky-100' : 'bg-sky-500/20 text-sky-200'}`}
              >
                Active cover ({stats.covered})
              </button>
            )}
            {stats.expiring > 0 && (
              <button
                type="button"
                onClick={() => setFilter(filter === 'expiring' ? 'all' : 'expiring')}
                className={`rounded-full px-3 py-1 ${filter === 'expiring' ? 'bg-rose-500/40 text-rose-100' : 'bg-rose-500/20 text-rose-200'}`}
              >
                Cover expiring &lt;2h ({stats.expiring})
              </button>
            )}
            {leads.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setFilter(filter === l.id ? 'all' : l.id)}
                className={`rounded-full px-3 py-1 ${filter === l.id ? 'bg-emerald-500/30 text-emerald-100' : 'bg-white/5 text-zinc-300'}`}
              >
                {l.name} ({stats.counts.get(l.id) ?? 0})
              </button>
            ))}
          </div>

          <input
            type="search"
            className={`${controlClass} mb-2`}
            placeholder="Search volunteers in this space…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <label className="flex items-center gap-2 py-2">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={(e) => {
                if (e.target.checked) {
                  select([...new Set([...selected, ...visibleMembers.map((m) => m.id)])]);
                } else {
                  const visibleIds = new Set(visibleMembers.map((m) => m.id));
                  select(selected.filter((id) => !visibleIds.has(id)));
                }
              }}
            />
            Select visible ({visibleMembers.length})
          </label>

          <div className="max-h-64 overflow-auto">
            {visibleMembers.map((m) => {
              const p = roster.get(m.id);
              const expiring = isExpiringSoon(p);
              return (
                <label key={m.id} className="flex items-center gap-3 border-t border-white/10 py-2">
                  <input
                    type="checkbox"
                    checked={selected.includes(m.id)}
                    onChange={(e) => select(e.target.checked ? [...selected, m.id] : selected.filter((id) => id !== m.id))}
                  />
                  <span>
                    {m.name}
                    <small className="block text-zinc-400">
                      {name(p?.captain_lead_id ?? null)}
                      {p?.cover_lead_id && p.cover_until && (
                        <span className={expiring ? ' text-rose-300' : ' text-sky-300'}>
                          {' · Cover by ' + name(p.cover_lead_id) + ' until ' + new Date(p.cover_until).toLocaleString()}
                          {expiring ? ' (expiring soon)' : ''}
                        </span>
                      )}
                    </small>
                  </span>
                </label>
              );
            })}
            {!visibleMembers.length && <p className="py-3 text-xs text-zinc-500">No volunteers match this filter.</p>}
          </div>

          {!leads.length && <p className="py-2 text-amber-200">Add a zone captain with an active captain account to this space first.</p>}

          <label className="mt-3 block">Assign or transfer to
            <select className={controlClass} value={lead} onChange={(e) => { choose(e.target.value); expires(''); }}>
              <option value="">Remove captain assignment</option>
              {leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          {lead && (
            <label className="mt-3 block">Temporary cover until (local time, optional)
              <input className={controlClass} type="datetime-local" value={until} onChange={(e) => expires(e.target.value)} />
            </label>
          )}
          <Button
            className="my-3"
            disabled={busy || !selected.length}
            onClick={() => {
              if (window.confirm((until ? 'Set temporary cover' : lead ? 'Change captain' : 'Remove assignment') + ' for ' + selected.length + ' volunteers?')) void save();
            }}
          >
            {busy ? 'Saving…' : 'Apply to selected (' + selected.length + ')'}
          </Button>

          <details>
            <summary className="cursor-pointer">Recent changes ({data.history.length})</summary>
            {data.history.map((h) => (
              <p className="border-t border-white/10 py-2" key={h.id}>
                {members.find((m) => m.id === h.member_id)?.name || 'Former member'} · {name(h.previous_lead)} → {name(h.next_lead)}
                {h.next_cover && h.cover_until ? ' · Cover by ' + name(h.next_cover) + ' until ' + new Date(h.cover_until).toLocaleString() : h.previous_cover ? ' · Cover removed' : ''}
                <small className="block">{new Date(h.changed_at).toLocaleString()} · {admins.find((a) => a.id === h.actor_id)?.name || (h.actor_id ? 'Former admin' : 'Roster change')}</small>
              </p>
            ))}
            {!data.history.length && <p>No changes yet.</p>}
          </details>
        </>
      )}
    </details>
  );
}
