'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AudienceRole, InboxItem, SenderKind, SentItem } from '@/app/lib/messages/model';

type Inbox = { items: InboxItem[]; unread: number };
type Desk = Inbox & {
  kind: SenderKind | null;
  roles?: AudienceRole[];
  teams?: { id: string; name: string; event: string }[];
  events?: { id: string; code: string; name: string }[];
  sent?: SentItem[];
};
const when = (at: string) =>
  new Date(at).toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'medium', timeStyle: 'short' });
const card = 'rounded-2xl border border-white/10 bg-black/25 p-5';

function useMessages<T extends Inbox>(endpoint: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const res = await fetch(endpoint, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw Error(body.message || 'Messages are unavailable.');
      setError('');
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Messages are unavailable.');
    }
  }, [endpoint]);
  useEffect(() => {
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [load]);
  // Messages count as seen once they have been on screen for two seconds.
  const unread = data?.items.filter((m) => !m.read).map((m) => m.id).join(',') ?? '';
  // Keep the "New" label for this visit even after the message is marked as seen.
  const fresh = useRef(new Set<string>());
  for (const id of unread ? unread.split(',') : []) fresh.current.add(id);
  useEffect(() => {
    if (!unread) return;
    const timer = setTimeout(() => {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'read', ids: unread.split(',') }),
      }).then((res) => {
        if (res.ok) void load();
      });
    }, 2000);
    return () => clearTimeout(timer);
  }, [unread, endpoint, load]);
  return { data, error, load, fresh: fresh.current };
}

function List({ items, fresh }: Inbox & { fresh: Set<string> }) {
  return (
    <ul className="mt-3 grid gap-3">
      {items.map((m) => (
        <li key={m.id} className="rounded-xl border border-white/10 px-4 py-3">
          <p className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            {(!m.read || fresh.has(m.id)) && (
              <span className="rounded-full bg-[var(--portal-accent,#2f9e74)] px-2 py-0.5 font-semibold text-white">New</span>
            )}
            <span className="font-semibold text-zinc-200">{m.from}</span> · {m.role} · {when(m.at)}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{m.body}</p>
        </li>
      ))}
      {!items.length && <li className="text-sm text-zinc-400">No messages yet.</li>}
    </ul>
  );
}

/** The volunteer's messages from their captain, supervisor and the event desk. */
export function VolunteerMessages() {
  const { data, fresh } = useMessages<Inbox>('/api/portal/messages');
  if (!data?.items.length) return null;
  return (
    <section className={card + ' lg:col-span-2'} aria-label="Messages">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
        <MessageSquare aria-hidden size={20} /> Messages
        {fresh.size > 0 && <span className="text-sm font-normal text-zinc-400">· {fresh.size} new</span>}
      </h2>
      <List {...data} fresh={fresh} />
    </section>
  );
}

/** Leads and the event desk: write to their own people, see who has read it, and read their own. */
export function MessageDesk({ title = 'Messages' }: { title?: string }) {
  const { data, error, load, fresh } = useMessages<Desk>('/api/admin/messages');
  return (
    <div className="grid gap-4">
      {error && (
        <p role="alert" className="text-rose-300">
          {error}{' '}
          <button className="underline" onClick={() => void load()}>
            Retry
          </button>
        </p>
      )}
      {data?.kind && <Compose data={data} sent={() => void load()} />}
      {data?.kind && !!data.sent?.length && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Sent</h2>
          <ul className="mt-3 grid gap-3">
            {data.sent.map((m) => (
              <li key={m.id} className="rounded-xl border border-white/10 px-4 py-3">
                <p className="text-xs text-zinc-400">
                  {m.audience} · {when(m.at)}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm">{m.body}</p>
                <p className="mt-2 text-sm font-medium">
                  {m.seen} of {m.total} have seen this
                </p>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
                  <div
                    className="h-full rounded-full bg-[var(--portal-accent,#2f9e74)]"
                    style={{ width: (m.total ? Math.round((m.seen / m.total) * 100) : 0) + '%' }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data && (
        <section className={card}>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <MessageSquare aria-hidden size={20} /> {title}
          </h2>
          <List {...data} fresh={fresh} />
        </section>
      )}
    </div>
  );
}

function Compose({ data, sent }: { data: Desk; sent: () => void }) {
  const roles = data.roles ?? [];
  const [chosen, choose] = useState<AudienceRole[]>(['Volunteers']);
  const [event, setEvent] = useState(data.events?.[0]?.id ?? '');
  const [teams, setTeams] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [count, setCount] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const admin = data.kind === 'admin';
  const options = (data.teams ?? []).filter((t) => !admin || t.event === event);
  const audience = { roles: chosen, teams, event: admin ? event : undefined };
  const key = JSON.stringify(audience);
  const ask = useRef(0);
  useEffect(() => {
    if (!chosen.length || (admin && !event)) return setCount(undefined);
    const n = ++ask.current;
    const timer = setTimeout(async () => {
      const res = await fetch('/api/admin/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', ...JSON.parse(key) }),
      });
      const result = await res.json().catch(() => ({}));
      if (n === ask.current) setCount(res.ok ? result.count : undefined);
    }, 400);
    return () => clearTimeout(timer);
  }, [key, admin, event, chosen.length]);
  async function submit() {
    if (!count || !body.trim()) return;
    if (!window.confirm('Send this message to ' + count + ' people?')) return;
    setBusy(true);
    setNote('');
    try {
      const res = await fetch('/api/admin/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', body, ...audience }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw Error(result.message || 'The message could not be sent.');
      setBody('');
      setNote('Sent to ' + result.count + ' people.');
      sent();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'The message could not be sent.');
    } finally {
      setBusy(false);
    }
  }
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  return (
    <section className={card + ' grid gap-4'} aria-label="New message">
      <h2 className="text-lg font-semibold">New message</h2>
      {admin && (
        <label className="grid gap-1 text-sm">
          Event
          <select
            className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
            value={event}
            onChange={(e) => {
              setEvent(e.target.value);
              setTeams([]);
            }}
          >
            {(data.events ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.code} · {e.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm">Send to</legend>
        <div className="flex flex-wrap gap-2">
          {roles.map((r) => (
            <label key={r} className="flex min-h-11 items-center gap-2 rounded-lg border border-white/15 px-3 text-sm">
              <input type="checkbox" checked={chosen.includes(r)} onChange={() => choose(toggle(chosen, r))} />
              {r === 'Volunteers' && data.kind === 'captain' ? 'My volunteers' : r}
            </label>
          ))}
        </div>
      </fieldset>
      {options.length > 1 && (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer content-center">
            {teams.length ? teams.length + ' of ' + options.length + ' teams' : admin ? 'Whole event' : 'All my teams'} · choose
            teams
          </summary>
          <div className="mt-2 grid max-h-56 gap-1 overflow-auto">
            {options.map((t) => (
              <label key={t.id} className="flex min-h-10 items-center gap-2">
                <input type="checkbox" checked={teams.includes(t.id)} onChange={() => setTeams(toggle(teams, t.id))} />
                {t.name}
              </label>
            ))}
          </div>
        </details>
      )}
      <label className="grid gap-1 text-sm">
        Message
        <textarea
          className="min-h-28 rounded-md border border-white/15 bg-black/40 px-3 py-2"
          maxLength={1000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a short, clear instruction"
        />
        <span className="text-xs text-zinc-400">{body.length} / 1000</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={busy || !count || !body.trim()} onClick={() => void submit()}>
          <Send aria-hidden size={16} /> {busy ? 'Sending…' : 'Send'}
        </Button>
        <span className="text-sm text-zinc-300" aria-live="polite">
          {count === undefined ? '' : count === 1 ? 'Reaches 1 person' : 'Reaches ' + count + ' people'}
        </span>
      </div>
      {note && (
        <p role="status" className="text-sm">
          {note}
        </p>
      )}
      <p className="text-xs text-zinc-400">
        Shown in the app, and pushed to phones that have notifications on. Recipients are fixed when you send.
      </p>
    </section>
  );
}
