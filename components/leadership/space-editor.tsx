'use client';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { controlClass } from '@/components/admin/console';

type Member = { id: string; code: string; name: string; lead: string | null; backup: boolean };
type Lead = { id: string; role: string; name: string };
type Req = { id: string; kind: string; status: string; note: string | null; created_at: string; payload: Record<string, unknown> };
type Space = {
  team: { id: string; name: string; description: string; requiredCount: number; backupCount: number };
  members: Member[];
  leads: Lead[];
  requests: Req[] | null;
  captains?: { id: string; name: string }[];
};
const label: Record<string, string> = {
  add_volunteers: 'Add volunteer',
  remove_volunteer: 'Remove volunteer',
  add_captain: 'Add captain',
  remove_captain: 'Remove captain',
  edit_space: 'Edit space',
};
const tone: Record<string, string> = {
  pending: 'text-amber-200',
  approved: 'text-emerald-300',
  rejected: 'text-rose-300',
  cancelled: 'text-zinc-400',
};

/**
 * Supervisor tools for one space. Captain assignment applies at once.
 * Everything else is sent to a super admin for approval.
 */
export function SpaceEditor({ teamId, onChanged }: { teamId: string; onChanged: () => void }) {
  const [data, setData] = useState<Space>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ id: string; code: string; name: string }[]>([]);
  const [captain, setCaptain] = useState('');
  const [role, setRole] = useState('zone_captain');
  const load = useCallback(
    async (captains = false) => {
      const r = await fetch('/api/leadership/team?team=' + teamId + (captains ? '&captains=1' : ''), { cache: 'no-store' }).catch(() => null);
      const d = r ? await r.json().catch(() => null) : null;
      if (r?.ok && d) setData((old) => ({ ...d, captains: d.captains ?? old?.captains }));
      else setMessage(d?.message || 'Space tools unavailable.');
    },
    [teamId],
  );
  useEffect(() => {
    setData(undefined);
    setMessage('');
    void load();
  }, [load]);
  useEffect(() => {
    if (q.trim().length < 3) return setFound([]);
    const timer = setTimeout(async () => {
      const r = await fetch('/api/leadership/team?team=' + teamId + '&q=' + encodeURIComponent(q.trim()), { cache: 'no-store' }).catch(() => null);
      const d = r?.ok ? await r.json().catch(() => null) : null;
      setFound(d?.results ?? []);
    }, 300);
    return () => clearTimeout(timer);
  }, [q, teamId]);
  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setMessage('');
    const r = await fetch('/api/leadership/team', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setMessage(d.message || (r?.ok ? 'Saved.' : 'Could not save.'));
    setBusy(false);
    await load(!!data?.captains);
    if (r?.ok && body.action === 'assign') onChanged();
    return r?.ok;
  }
  if (!data) return message ? <p className="text-sm text-amber-200">{message}</p> : null;
  const editing = data.requests !== null;
  const ask = (kind: string, payload: Record<string, unknown>) => send({ action: 'request', team: teamId, kind, payload });
  const pending = (data.requests ?? []).filter((r) => r.status === 'pending');
  const recent = (data.requests ?? []).filter((r) => r.status !== 'pending').slice(0, 5);

  return (
    <section className="mb-4 grid gap-4 rounded-2xl border border-white/10 p-4" aria-label="Manage space">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Manage space</h3>
        {!editing && <small className="text-zinc-400">Requests need migration 042</small>}
      </div>

      <details open>
        <summary className="cursor-pointer font-medium">Volunteers · {data.members.length}</summary>
        <ul className="mt-2 divide-y divide-white/10">
          {data.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <b className="block truncate">{m.name}</b>
                <small className="text-zinc-400">
                  {m.code}
                  {m.backup ? ' · backup' : ''}
                </small>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <select
                  className={controlClass}
                  style={{ width: 'auto', maxWidth: '12rem' }}
                  aria-label={'Captain for ' + m.name}
                  disabled={busy || !data.leads.length}
                  value={m.lead ?? ''}
                  onChange={(e) => void send({ action: 'assign', team: teamId, members: [m.id], lead: e.target.value || null })}
                >
                  <option value="">No captain</option>
                  {data.leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                {editing && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => confirm('Ask an admin to remove ' + m.name + '?') && void ask('remove_volunteer', { memberId: m.id })}
                  >
                    Remove
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {editing && (
          <div className="mt-3 grid gap-2">
            <input
              className={controlClass}
              type="search"
              placeholder="Add volunteer: ID or name (3+ letters)"
              aria-label="Find a volunteer to add"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {found.map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2">
                <span>
                  {v.name} <small className="text-zinc-400">{v.code}</small>
                </span>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    if (await ask('add_volunteers', { registrationIds: [v.id], assignmentRole: 'primary' })) setQ('');
                  }}
                >
                  Request add
                </Button>
              </div>
            ))}
            {q.trim().length >= 3 && !found.length && <small className="text-zinc-400">No available volunteers found</small>}
          </div>
        )}
      </details>

      <details>
        <summary className="cursor-pointer font-medium" onClick={() => !data.captains && void load(true)}>
          Captains · {data.leads.length}
        </summary>
        <ul className="mt-2 divide-y divide-white/10">
          {data.leads.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {l.name} <small className="text-zinc-400">{l.role === 'co_zone_captain' ? 'Co-captain' : 'Captain'}</small>
              </span>
              {editing && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => confirm('Ask an admin to remove ' + l.name + '?') && void ask('remove_captain', { leadId: l.id })}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
        {editing && (
          <div className="mt-3 flex flex-wrap gap-2">
            <select className={controlClass} style={{ width: 'auto' }} aria-label="Captain account" value={captain} onChange={(e) => setCaptain(e.target.value)}>
              <option value="">Choose captain</option>
              {(data.captains ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select className={controlClass} style={{ width: 'auto' }} aria-label="Captain role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="zone_captain">Captain</option>
              <option value="co_zone_captain">Co-captain</option>
            </select>
            <Button
              disabled={busy || !captain}
              onClick={async () => {
                if (await ask('add_captain', { adminId: captain, role })) setCaptain('');
              }}
            >
              Request add
            </Button>
          </div>
        )}
      </details>

      {editing && (
        <details>
          <summary className="cursor-pointer font-medium">Space details</summary>
          <form
            className="mt-3 grid gap-2 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const changes: Record<string, unknown> = {};
              const name = String(f.get('name') || '').trim();
              const description = String(f.get('description') || '').trim();
              const required = Number(f.get('required'));
              const backup = Number(f.get('backup'));
              if (name && name !== data.team.name) changes.name = name;
              if (description !== data.team.description) changes.description = description;
              if (required !== data.team.requiredCount) changes.requiredCount = required;
              if (backup !== data.team.backupCount) changes.backupCount = backup;
              if (!Object.keys(changes).length) return setMessage('Nothing changed.');
              void ask('edit_space', changes);
            }}
          >
            <label className="grid gap-1 text-sm">
              Name
              <input className={controlClass} name="name" defaultValue={data.team.name} maxLength={120} required />
            </label>
            <label className="grid gap-1 text-sm">
              Description
              <input className={controlClass} name="description" defaultValue={data.team.description} maxLength={2000} />
            </label>
            <label className="grid gap-1 text-sm">
              Required volunteers
              <input className={controlClass} name="required" type="number" min={0} max={5000} defaultValue={data.team.requiredCount} />
            </label>
            <label className="grid gap-1 text-sm">
              Backup volunteers
              <input className={controlClass} name="backup" type="number" min={0} max={5000} defaultValue={data.team.backupCount} />
            </label>
            <Button className="sm:col-span-2" disabled={busy}>
              Request change
            </Button>
          </form>
        </details>
      )}

      {(pending.length > 0 || recent.length > 0) && (
        <div className="grid gap-1">
          <b className="text-sm">Requests</b>
          {[...pending, ...recent].map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                {label[r.kind] || r.kind} · <span className={tone[r.status]}>{r.status}</span>
                {r.note ? <span className="text-zinc-400"> · “{r.note}”</span> : null}
              </span>
              {r.status === 'pending' && (
                <button className="underline" disabled={busy} onClick={() => void send({ action: 'cancel', id: r.id })}>
                  Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
