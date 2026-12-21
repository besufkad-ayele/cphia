'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { adminFetch } from '@/app/lib/admin/messages';
import { Button } from '@/components/ui/button';
import { MessageDesk } from '@/components/messages/messages';

type Broadcast = {
  id: string;
  channel: string;
  subject: string;
  body: string;
  createdAt: string;
  recipients: number;
};

export default function BroadcastsPage() {
  const [rows, setRows] = useState<Broadcast[]>([]);
  const [cohortId, setCohortId] = useState('');
  const [cohorts, setCohorts] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const [list, cohortPayload] = await Promise.all([
      adminFetch<{ broadcasts: Broadcast[] }>('/api/admin/broadcasts'),
      fetch('/api/admin/cohorts').then((response) => (response.ok ? response.json() : { cohorts: [] })),
    ]);
    setRows(list.broadcasts || []);
    setCohorts(Array.isArray(cohortPayload.cohorts) ? cohortPayload.cohorts : []);
  }

  useEffect(() => {
    void load().catch((reason) => toast.error(reason instanceof Error ? reason.message : 'Load failed'));
  }, []);

  async function send() {
    if (!cohortId || !body.trim()) {
      toast.error('Pick a cohort and write a message.');
      return;
    }
    setBusy(true);
    try {
      await adminFetch('/api/admin/broadcasts', {
        method: 'POST',
        body: JSON.stringify({
          cohortId,
          channel: 'email',
          subject: subject || 'Volunteer notice',
          body,
        }),
      });
      toast.success("Sending now. Each recipient's status is recorded as it goes.");
      setBody('');
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Send failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 p-4 text-white">
      <div>
        <h1 className="text-2xl font-semibold">Broadcasts</h1>
        <p className="text-sm text-zinc-400">Email every approved volunteer in a cohort. They receive your subject and message exactly as written. SMS is not connected yet.</p>
      </div>
      <section className="grid gap-3">
        <div>
          <h2 className="text-lg font-medium">Team messages</h2>
          <p className="text-sm text-zinc-400">
            In the app and by push, with read receipts. Supervisors and captains can message their own people from the leadership desk.
          </p>
        </div>
        <MessageDesk title="Messages to me" />
      </section>
      <h2 className="text-lg font-medium">Email broadcast</h2>
      <section className="grid max-w-xl gap-3 rounded-2xl border border-white/10 bg-black/25 p-4">
        <select
          className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
          value={cohortId}
          onChange={(event) => setCohortId(event.target.value)}
        >
          <option value="">Select cohort</option>
          {cohorts.map((cohort) => (
            <option key={cohort.id} value={cohort.id}>
              {cohort.code} · {cohort.name}
            </option>
          ))}
        </select>
        <input
          className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
          placeholder="Subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        />
        <textarea
          className="min-h-28 rounded-md border border-white/15 bg-black/40 px-3 py-2"
          placeholder="Message body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <Button type="button" className="h-11 w-fit" disabled={busy} onClick={() => void send()}>
          {busy ? 'Sending…' : 'Send email broadcast'}
        </Button>
      </section>
      <section className="grid gap-2">
        <h2 className="text-lg font-medium">Recent</h2>
        {rows.map((row) => (
          <article key={row.id} className="rounded-xl border border-white/10 px-4 py-3 text-sm">
            <p className="font-medium">{row.subject || '(no subject)'}</p>
            <p className="text-zinc-400">
              {row.channel} · {row.recipients} recipients · {new Date(row.createdAt).toLocaleString()}
            </p>
          </article>
        ))}
        {!rows.length ? <p className="text-sm text-zinc-500">No broadcasts yet.</p> : null}
      </section>
    </div>
  );
}
