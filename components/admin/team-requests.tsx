'use client';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Item = {
  id: string;
  kind: string;
  team: string;
  teamId: string;
  by: string;
  at: string;
  names: string[];
  changes: Record<string, unknown>;
};
const title: Record<string, string> = {
  add_volunteers: 'Add volunteers',
  remove_volunteer: 'Remove volunteer',
  add_captain: 'Add captain',
  remove_captain: 'Remove captain',
  edit_space: 'Edit space',
};
const field: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  sector: 'Sector',
  subsector: 'Subsector',
  requiredCount: 'Required',
  backupCount: 'Backup',
};

/** Supervisor requests waiting for a super admin. Hidden when there are none. */
export function TeamRequests({ onChange }: { onChange?: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/team-requests', { cache: 'no-store' }).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    setItems(d?.requests ?? null);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!items?.length) return null;
  const decide = async (item: Item, decision: 'approve' | 'reject') => {
    const note = decision === 'reject' ? prompt('Reason (shown to the supervisor)') ?? undefined : undefined;
    if (decision === 'reject' && note === undefined) return;
    setBusy(item.id);
    const r = await fetch('/api/admin/team-requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: item.id, decision, note: note || undefined }),
    }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy('');
    if (r?.ok) toast.success(d.message || 'Saved');
    else toast.error(d.message || 'Could not save');
    await load();
    onChange?.();
  };
  return (
    <Card className="border-[#e7c15a]/40">
      <CardHeader>
        <CardTitle>Supervisor requests · {items.length}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-white/10">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <b>{title[item.kind] || item.kind}</b> · {item.team}
                <p className="text-sm text-zinc-400">
                  {item.by} · {new Date(item.at).toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa' })}
                </p>
                {item.names.length > 0 && <p className="text-sm">{item.names.join(', ')}</p>}
                {item.kind === 'edit_space' && (
                  <p className="text-sm">
                    {Object.entries(item.changes)
                      .filter(([k, v]) => field[k] && v !== undefined)
                      .map(([k, v]) => field[k] + ': ' + String(v))
                      .join(' · ')}
                  </p>
                )}
                {item.changes.as === 'backup' && <p className="text-sm text-zinc-400">As backup</p>}
                {item.changes.role === 'co_zone_captain' && <p className="text-sm text-zinc-400">As co-zone captain</p>}
              </div>
              <div className="flex gap-2">
                <Button disabled={!!busy} onClick={() => void decide(item, 'approve')}>
                  Approve
                </Button>
                <Button variant="outline" disabled={!!busy} onClick={() => void decide(item, 'reject')}>
                  Reject
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
