'use client';
import { useState } from 'react';
import { CheckCard, TeamAlert } from './check-card';
import {
  alertText,
  assistanceText,
  clock,
  makeCheck,
  minute,
  phase,
  visibleTo,
  type Board,
  type Role,
  type Row,
} from '@/app/lib/tracking/model';
import { PageHeader, Banner, controlClass, Field } from '@/components/admin/console';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const roles = [
  ['volunteer', 'Volunteer'],
  ['captain', 'Zone captain'],
  ['supervisor', 'Supervisor'],
] as const;
export function previewRole(key?: string) {
  const url = new URL(window.location.href);
  url.searchParams.set('tab', 'checks');
  if (key) url.searchParams.set('preview', key);
  else url.searchParams.delete('preview');
  window.history.replaceState(null, '', url);
}
export function RolePreview({ board, roleKey }: { board: Board; roleKey: string }) {
  const role = roles.find(([key]) => key === roleKey)?.[1] ?? 'Volunteer';
  const { first, second, deadline, escalation } = board.settings;
  const stages = [
    'On-demand request',
    'Scheduled check',
    'First reminder · ' + first + ' min',
    'Final reminder · ' + second + ' min',
    'Missed · ' + deadline + ' min',
    'Escalated · ' + escalation + ' min',
    'GPS unavailable',
    'Confirmed',
  ];
  const [step, setStep] = useState(0);
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4">
      <PageHeader kicker="LIVE · DEMO" title="Participant preview">
        <button className={buttonVariants({ variant: 'outline' })} onClick={() => previewRole()}>
          Back to checks
        </button>
      </PageHeader>
      <button className={buttonVariants({ variant: 'outline' })} onClick={() => previewRole('register')}>
        {board.rows.some((r) => r.team === 'aicc-practice')
          ? 'Open practice shift →'
          : 'Register a practice team →'}
      </button>
      <Banner message="Practice only. These actions stay in this preview. No GPS, attendance changes or notifications." />
      <nav aria-label="Preview role" className="flex flex-wrap gap-2">
        {roles.map(([key, title]) => (
          <button
            key={key}
            onClick={() => previewRole(key)}
            aria-current={title === role ? 'page' : undefined}
            className={cn(
              buttonVariants({ variant: title === role ? 'default' : 'outline' }),
              'h-10 cursor-pointer',
            )}
          >
            {title}
          </button>
        ))}
      </nav>
      <Field label="Preview a request or alert">
        <select className={controlClass} value={step} onChange={(e) => setStep(Number(e.target.value))}>
          {stages.map((s, i) => (
            <option value={i} key={i}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      <Scenario key={role + step} role={role} board={board} step={step} />
    </section>
  );
}
function Scenario({ role, board, step }: { role: Role; board: Board; step: number }) {
  const [agreed, agree] = useState(false),
    [done, finish] = useState(step === 7),
    [help, assist] = useState(false),
    [review, open] = useState(false),
    [requested, request] = useState<string[]>([]);
  const [now] = useState(() => Math.floor(board.now / minute) * minute);
  const s = board.settings;
  const me = board.rows.find((r) => r.role === role);
  if (!me) return <p>No active sample for this role.</p>;
  const lead = role !== 'Volunteer';
  const team = lead
    ? board.rows.filter(
        (r) => r.person !== me.person && visibleTo(r, me.person, [me.team], role === 'Zone captain'),
      )
    : [];
  const elapsed = [0, 0, s.first, s.second, s.deadline, s.escalation, 0, 0][step];
  const c = makeCheck(me.id, step === 0 ? 'Manual' : 'Scheduled', now - elapsed * minute, s);
  if (help || step === 6) c.result = 'Unavailable';
  c.inPerson = help;
  const row: Row = {
    ...me,
    duty: 'On duty',
    shift: 'Day shift',
    end: now + 4 * 60 * minute,
    status: done ? 'Inside' : 'Pending',
    pending: done ? undefined : c,
    next: s.interval - elapsed < 240 ? now + (s.interval - elapsed) * minute : undefined,
  };
  const stage = phase(c, now);
  const reset = () => {
    agree(false);
    finish(step === 7);
    assist(false);
    open(false);
    request([]);
  };
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <div className="tracking grid min-w-0 gap-3">
        <div className="text-sm text-zinc-400">
          {lead ? 'Admin desk' : 'Volunteer portal'} · {me.name}
        </div>
        {lead && (
          <TeamAlert
            alerts={team.length && !requested.includes(team[0].id) ? 1 : 0}
            assistance={team.length > 1 ? 1 : 0}
            onReview={() => open(!review)}
          />
        )}
        {review && (
          <Card>
            <CardHeader>
              <CardTitle>{me.space} · Team checks</CardTitle>
            </CardHeader>
            <CardContent>
              {team.map((r, i) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 py-2"
                  key={r.id}
                >
                  <div>
                    {r.name} · {r.role}
                    <p className="text-xs text-zinc-400">
                      {requested.includes(r.id)
                        ? 'Check pending'
                        : i === 0
                          ? 'Escalated'
                          : i === 1
                            ? 'In-person requested'
                            : 'Inside'}
                    </p>
                  </div>
                  <button
                    disabled={i === 1 || requested.includes(r.id)}
                    onClick={() => request([...requested, r.id])}
                  >
                    {requested.includes(r.id) || i === 1 ? 'Pending' : 'Request'}
                  </button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        <CheckCard
          simulate
          r={row}
          now={now}
          retention={s.retention}
          agreed={agreed}
          agree={agree}
          busy={false}
          submit={() => {
            finish(true);
            assist(false);
          }}
          assist={() => {
            assist(true);
            agree(false);
          }}
        />
        <button onClick={reset}>Reset example</button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Alert examples</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <div>
            <p className="mb-1 text-xs text-zinc-400">Telegram / optional browser notification</p>
            {done
              ? 'Check completed. No further reminders for this request.'
              : stage === 4
                ? 'At escalation, the alert goes to eligible team leads.'
                : alertText[stage]}
          </div>
          {help && <p className="text-amber-200">For eligible leads · {assistanceText}</p>}
          {lead && (
            <div>
              <p className="mb-1 text-xs text-zinc-400">Incoming team escalation</p>
              {alertText[4]}
              <p className="mt-2 text-zinc-400">
                {role === 'Zone captain'
                  ? 'Assigned volunteers only.'
                  : 'Assigned volunteers and zone captains.'}{' '}
                Select Review checks to try a team request.
              </p>
            </div>
          )}
          <div className="border-t border-white/10 pt-3">
            <b>Check timeline · EAT</b>
            {[c.due, ...c.reminders, c.flag, c.escalate].map((time, i) => (
              <div
                key={i}
                className={cn(
                  'mt-2 flex justify-between',
                  !done && stage === i ? 'text-[#e7c15a]' : 'text-zinc-400',
                )}
              >
                <span>{['Request', 'First reminder', 'Final reminder', 'Flag missed', 'Escalate'][i]}</span>
                <span>{clock(time)}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-zinc-400">
            Example timings for an unanswered request. Attendance stays unchanged.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
