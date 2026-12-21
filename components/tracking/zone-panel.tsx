'use client';
import { useState, type ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { dimensions, zoneColor } from '@/app/lib/tracking/geometry';
import { overlapWarnings, within } from '@/app/lib/tracking/zones';
import type { Board, BoardZone } from '@/app/lib/tracking/model';

const outline = buttonVariants({ variant: 'outline', size: 'lg' });
const primary = cn(buttonVariants(), 'h-11');
const label: Record<string, string> = {
  active: 'Active',
  inactive: 'Off',
  proposed: 'Waiting for review',
  endorsed: 'Endorsed · waiting for admin',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  approved: 'Approved · applied',
  expired: 'Expired',
};
const tone: Record<string, string> = {
  active: 'text-emerald-300',
  inactive: 'text-zinc-400',
  proposed: 'text-amber-200',
  endorsed: 'text-amber-200',
  rejected: 'text-rose-300',
  expired: 'text-zinc-400',
};
type Send = (body: Record<string, unknown>) => Promise<unknown>;

/**
 * Zones and proposals for the signed-in account. The server decides what each account may
 * do and marks it on every zone; this panel only shows those choices.
 */
export function ZonePanel({
  d,
  send,
  busy,
  editing,
  spaces,
  onEdit,
  onChange,
}: {
  d: Board;
  send: Send;
  busy: boolean;
  editing: boolean;
  spaces: Map<string, string>;
  onEdit: (z: BoardZone) => void;
  onChange: (z: BoardZone) => void;
}) {
  const [showClosed, setShowClosed] = useState(false);
  const byId = new Map(d.zones.map((z) => [z.id, z]));
  const space = (team: string) => spaces.get(team) || d.rows.find((r) => r.team === team)?.space || 'Operational space';
  const who = (person?: string) =>
    (person && d.rows.find((r) => r.person === person)?.name) || (person === d.self ? 'You' : 'A team lead');
  const state = (z: BoardZone) => z.state ?? 'active';
  const pendingState = (z: BoardZone) => ['proposed', 'endorsed'].includes(state(z));
  const closedState = (z: BoardZone) => ['rejected', 'withdrawn', 'approved', 'expired'].includes(state(z));
  const queue = d.zones.filter((z) => z.step);
  const mine = d.zones.filter((z) => z.mine && (pendingState(z) || closedState(z)) && !z.step);
  const current = d.zones.filter((z) => ['active', 'inactive'].includes(state(z)));
  const others = d.zones.filter((z) => pendingState(z) && !z.step && !z.mine);
  const closed = d.zones.filter((z) => closedState(z) && !z.mine);
  if (!d.zones.length && !d.manage && !d.propose) return null;

  const decide = (z: BoardZone, decision: 'approve' | 'reject') => {
    const note = decision === 'reject' ? prompt('Reason for rejecting ' + z.name + ' (shared with the proposer)') : undefined;
    if (decision === 'reject' && (!note || note.trim().length < 3)) return;
    void send({ action: 'reviewZone', zoneId: z.id, version: z.version ?? 0, decision, note: note || undefined });
  };
  const describe = (z: BoardZone) => {
    const parent = z.parent ? byId.get(z.parent) : undefined;
    const notes: string[] = [];
    if (z.kind === 'sub') {
      if (!parent) notes.push('Parent zone not visible or removed');
      else if (!within(z, parent)) notes.push('No longer inside ' + parent.name);
    }
    for (const o of overlapWarnings(z, d.zones, d.now)) notes.push('Overlaps ' + o.name);
    return (
      <div className="min-w-0 border-l-4 pl-3" style={{ borderColor: zoneColor(z) }}>
        <b>{z.name}</b> · {space(z.team)}
        <span className={cn('ml-2 text-xs', tone[state(z)])}>{label[state(z)]}</span>
        {z.locked ? <span className="ml-2 text-xs">· Locked</span> : null}
        <small className="block text-zinc-400">
          {z.kind === 'sub'
            ? 'Captain posting' + (parent ? ' in ' + parent.name : '') + (z.day ? ' · ' + z.day : '')
            : z.replaces
              ? 'Changes ' + (byId.get(z.replaces)?.name ?? 'an existing zone')
              : 'Boundary'}{' '}
          · {dimensions(z)}
          {z.indoor ? ' · indoor ' + z.indoor + ' m' : ''}
          {z.proposer && (pendingState(z) || closedState(z)) ? ' · Proposed by ' + who(z.proposer) : ''}
        </small>
        {(z.reviews ?? []).map((r, i) => (
          <small key={i} className="block text-zinc-300">
            {r.role} {r.decision} · {new Date(r.at).toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa' })} EAT
            {r.note ? ' · “' + r.note + '”' : ''}
          </small>
        ))}
        {notes.length > 0 && (pendingState(z) || z.step) && (
          <small className="block text-amber-200">⚠ {notes.join(' · ')}</small>
        )}
      </div>
    );
  };
  const item = (z: BoardZone, buttons: ReactNode) => (
    <div key={z.id} className="mt-3 flex flex-wrap items-start justify-between gap-3 border-t border-white/10 pt-3">
      {describe(z)}
      <div className="flex flex-wrap gap-2">{buttons}</div>
    </div>
  );
  return (
    <>
      {queue.length > 0 && (
        <Card className="border-amber-300/30">
          <CardHeader>
            <CardTitle>Waiting for your decision · {queue.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-zinc-400">
              Sub-zones only add a posting indicator for their captain. They never change location check
              results, alerts, attendance or performance.
            </p>
            {queue.map((z) =>
              item(
                z,
                <>
                  <button className={primary} disabled={busy || editing} onClick={() => decide(z, 'approve')}>
                    {z.step === 'endorse' ? 'Endorse' : 'Approve'}
                  </button>
                  <button className={outline} disabled={busy || editing} onClick={() => decide(z, 'reject')}>
                    Reject
                  </button>
                </>,
              ),
            )}
          </CardContent>
        </Card>
      )}
      {mine.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>My proposals · {mine.length}</CardTitle>
          </CardHeader>
          <CardContent>
            {mine.map((z) =>
              item(
                z,
                pendingState(z) && (
                  <button
                    className={outline}
                    disabled={busy}
                    onClick={() => {
                      if (confirm('Withdraw ' + z.name + '?'))
                        void send({ action: 'withdrawZone', zoneId: z.id, version: z.version ?? 0 });
                    }}
                  >
                    Withdraw
                  </button>
                ),
              ),
            )}
          </CardContent>
        </Card>
      )}
      <Card>
        <details className="px-4" open>
          <summary className="cursor-pointer font-medium">
            Zones ({current.length}){others.length ? ' · ' + others.length + ' in review' : ''}
          </summary>
          {!current.length && <p className="mt-3 text-zinc-400">No zones in your spaces yet.</p>}
          {current.map((z) =>
            item(
              z,
              d.manage ? (
                <>
                  <button className={outline} disabled={busy || editing || z.locked} onClick={() => onEdit(z)}>
                    Edit
                  </button>
                  <button
                    className={outline}
                    disabled={busy || editing || z.locked}
                    onClick={() =>
                      void send({ action: 'zoneActive', zoneId: z.id, version: z.version ?? 0, active: state(z) !== 'active' })
                    }
                  >
                    {state(z) === 'active' ? 'Turn off' : 'Turn on'}
                  </button>
                  <button
                    className={outline}
                    disabled={busy || editing}
                    onClick={() => void send({ action: 'lockZone', zoneId: z.id, version: z.version ?? 0, locked: !z.locked })}
                  >
                    {z.locked ? 'Unlock' : 'Lock'}
                  </button>
                  <button
                    className={outline}
                    disabled={busy || editing || z.locked}
                    onClick={() => {
                      if (confirm('Remove ' + z.name + '? Its history is kept.'))
                        void send({ action: 'deleteZone', zoneId: z.id, version: z.version ?? 0 });
                    }}
                  >
                    Remove
                  </button>
                </>
              ) : d.propose === 'boundary' && z.kind !== 'sub' && !z.locked ? (
                <button className={outline} disabled={busy || editing} onClick={() => onChange(z)}>
                  Propose a change
                </button>
              ) : null,
            ),
          )}
          {others.map((z) => item(z, null))}
          {closed.length > 0 && (
            <button className="mt-3 mb-1 text-xs underline" onClick={() => setShowClosed(!showClosed)}>
              {showClosed ? 'Hide' : 'Show'} closed proposals ({closed.length})
            </button>
          )}
          {showClosed && closed.map((z) => item(z, null))}
          <div className="h-3" />
        </details>
      </Card>
    </>
  );
}
