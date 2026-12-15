'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { CheckCard, TeamAlert } from './check-card';
import {
  rehearsalTeam,
  canRequest,
  needsAttention,
  clock,
  phase,
  alertText,
  type Row,
  type Board,
} from '@/app/lib/tracking/model';
import { PageHeader, Banner, Field, controlClass } from '@/components/admin/console';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { previewRole } from './role-preview';
import type { useBoard } from './client';
const MapView = dynamic(() => import('./map'), { ssr: false });
const roles = ['Volunteer', 'Zone captain', 'Supervisor'];
const btn = (active = false) =>
  cn(buttonVariants({ variant: active ? 'default' : 'outline' }), 'h-10 cursor-pointer');
export type Send = ReturnType<typeof useBoard>['send'];
export function FollowUp({ row, send, busy }: { row: Row; send: Send; busy: boolean }) {
  const c = row.pending;
  if (!c) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <button
        className={btn()}
        disabled={busy}
        onClick={() => {
          if (
            confirm(
              'Confirm that you personally verified ' +
                row.name +
                ' in person? This closes the check without changing attendance.',
            )
          )
            void send({ action: 'verifyPhysical', id: row.id, check: c.id });
        }}
      >
        Verify in person
      </button>
      {row.status !== 'Escalated' && (
        <button
          className={btn()}
          disabled={busy}
          onClick={() => {
            if (confirm('Flag this check for immediate review?'))
              void send({ action: 'raiseCheck', id: row.id, check: c.id });
          }}
        >
          Escalate
        </button>
      )}
    </div>
  );
}
export function Rehearsal({
  board,
  send,
  busy,
  message,
  view,
}: {
  board: Board;
  send: Send;
  busy: boolean;
  message: string;
  view: string;
}) {
  const people = board.rows
    .filter((r) => r.team === 'aicc-practice')
    .sort((a, b) => a.code.localeCompare(b.code));
  const me = people.find((r) => r.role === roles[Number(view.replace('practice-', ''))]) ?? people[0];
  const [agreed, agree] = useState('');
  const [teamView, showTeam] = useState(false);
  const [selected, select] = useState('');
  const team = me
    ? rehearsalTeam(people, me).sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)))
    : [];
  const request = (r: Row) => {
    if (canRequest(r, board.now)) void send({ action: 'request', ids: [r.id] });
  };
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4">
      <PageHeader kicker="LIVE · AICC" title={people.length ? 'Practice shift' : 'Register a practice team'}>
        <button className={btn()} onClick={() => previewRole()}>
          Admin checks
        </button>
      </PageHeader>
      <Banner message="Sample database only. These profiles share a practice shift. No real accounts, GPS, messages or attendance changes." />
      {message &&
        !message.startsWith('Location received') &&
        !message.startsWith('In-person check requested') && (
          <p className="text-sm text-emerald-200" role="status">
            {message}
          </p>
        )}
      {!people.length ? (
        <Card>
          <CardHeader>
            <CardTitle>AICC rehearsal · 8 hours</CardTitle>
            <p className="text-sm text-zinc-400">
              Use fictional names. Registration simulates approval, team assignment and the start of duty.
            </p>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                const names = new FormData(e.currentTarget).getAll('name');
                void send({ action: 'registerDemo', names });
              }}
            >
              {roles.map((role, i) => (
                <Field key={role} label={role}>
                  <input
                    className={controlClass}
                    name="name"
                    required
                    minLength={2}
                    maxLength={40}
                    defaultValue={['Rahel Demo', 'Miki Demo', 'Selam Demo'][i]}
                  />
                </Field>
              ))}
              <button className={btn(true)} disabled={busy}>
                Register three sample profiles
              </button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <>
          <nav className="flex flex-wrap gap-2" aria-label="Practice role">
            {roles.map((role, i) => (
              <button
                key={role}
                className={btn(me.role === role)}
                aria-pressed={me.role === role}
                disabled={busy || !people.some((r) => r.role === role)}
                onClick={() => {
                  previewRole('practice-' + i);
                  agree('');
                  select('');
                  showTeam(false);
                }}
              >
                {role}
              </button>
            ))}
          </nav>
          <div className="tracking grid min-w-0 gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-zinc-400">
                {me.role === 'Volunteer' ? 'Volunteer portal' : 'Admin desk'} · {me.code}
              </p>
              <h2 className="text-xl font-semibold">{me.name}</h2>
            </div>
            {me.role !== 'Volunteer' && (
              <>
                <TeamAlert
                  alerts={team.filter((r) => r.status === 'Escalated').length}
                  assistance={team.filter((r) => r.pending?.inPerson).length}
                  onReview={() => showTeam(true)}
                />
                <div className="flex gap-2">
                  <button aria-pressed={!teamView} onClick={() => showTeam(false)}>
                    My checks
                  </button>
                  <button aria-pressed={teamView} onClick={() => showTeam(true)}>
                    My team ({team.length})
                  </button>
                </div>
              </>
            )}
            {teamView && me.role !== 'Volunteer' ? (
              <>
                {team.map((r) => (
                  <Card key={r.id}>
                    <CardContent className="grid gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <b>
                            {r.name} · {r.role}
                          </b>
                          <p className="text-amber-200">
                            {r.status} {r.pending?.inPerson && '· In-person requested'}
                          </p>
                        </div>
                        <button disabled={busy || !canRequest(r, board.now)} onClick={() => request(r)}>
                          {canRequest(r, board.now) ? 'Request location' : 'Check pending'}
                        </button>
                      </div>
                      <FollowUp row={r} send={send} busy={busy} />
                    </CardContent>
                  </Card>
                ))}
                <p className="text-sm text-zinc-400">
                  Team map · Pins appear after a simulated location response.
                </p>
                <div className="live-desk">
                  <MapView
                    sample
                    groups={[]}
                    rows={team}
                    zones={board.zones.filter((z) => z.team === me.team)}
                    selected={selected}
                    onSelect={select}
                    draw={null}
                    polygon={false}
                    change={() => {}}
                    onRequest={request}
                  />
                </div>
              </>
            ) : (
              <>
                <CheckCard
                  key={me.id}
                  r={me}
                  now={board.now}
                  retention={board.settings.retention}
                  agreed={agreed === me.pending?.id}
                  agree={(v) => agree(v && me.pending ? me.pending.id : '')}
                  busy={busy}
                  submit={() =>
                    void send({ action: 'share', id: me.id, check: me.pending?.id, consent: true })
                  }
                  assist={() => {
                    agree('');
                    void send({ action: 'decline', id: me.id, check: me.pending?.id, inPerson: true });
                  }}
                />
                {me.pending && (
                  <Card>
                    <CardContent className="grid gap-2">
                      <b>Alert preview · {clock(board.now)} EAT</b>
                      <p>
                        {phase(me.pending, board.now) === 4
                          ? 'Escalated for review'
                          : alertText[phase(me.pending, board.now)]}
                      </p>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </div>
          <button className={btn()} onClick={() => previewRole('volunteer')}>
            Explore reminder stages
          </button>
        </>
      )}
    </section>
  );
}
