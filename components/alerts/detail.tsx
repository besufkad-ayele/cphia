import { Countdown, SharePosition } from './operations';
import { CircleCheck, CircleX } from 'lucide-react';
import { Photo } from './photo';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  available,
  recipientLabels,
  ref,
  stage,
  type Board,
  type View,
  type Action,
} from '@/app/lib/alerts/model';
import type { Send } from './compose';
export const clock = (at: number) =>
  new Date(at).toLocaleString('en-GB', {
    timeZone: 'Africa/Addis_Ababa',
    dateStyle: 'short',
    timeStyle: 'short',
  });
export function Detail({
  item: i,
  send,
  data,
  back,
  endpoint,
}: {
  endpoint?: string;
  item: View;
  send: Send;
  data: Board;
  back: () => void;
}) {
  const [act, choose] = useState<Action>('Message');
  const action = i.allowed.includes(act) ? act : i.allowed[0];
  function submit(a: Action, values = {}) {
    return send({ id: i.id, revision: i.revision, action: a, ...values });
  }
  return (
    <Card>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={back}>
            ← Back
          </Button>
          <span className={'priority ' + i.priority}>{i.priority}</span>
          {ref(i)} · {i.status}
          {stage(i, data.now) > 0 && ' · Routed to management'}
        </div>
        {i.confidential && <strong>Confidential · Identified safeguarding report</strong>}
        {!i.confidential && i.recipient && (
          <p className="text-amber-200">
            Sent to · {recipientLabels[i.recipient]}
            {i.direct ? ' + management' : ''}
          </p>
        )}
        <h2 className="text-xl font-semibold">{i.category}</h2>
        <p>
          {i.name} {i.code} · {i.source} · {clock(i.created)} EAT
        </p>
        <p>
          {i.area.name} · {i.area.shift || 'Off shift'} · {i.place}{' '}
          {i.point && [i.point.lat.toFixed(5), i.point.lng.toFixed(5)].join(', ')}
        </p>
        {i.phone && (
          <a className="text-[#e7c15a] underline" href={'tel:' + i.phone.replace(/[^+0-9]/g, '')}>
            Call reporter {i.phone}
          </a>
        )}
        {i.callback && <strong>Private callback requested</strong>}
        <p className="whitespace-pre-wrap">{i.details}</p>
        {i.hasPhoto && (
          <Photo url={endpoint ? endpoint + '?photo=' + i.id : undefined} practicePhoto={i.practicePhoto} />
        )}
        {i.count && (
          <p>
            Staffing · {i.assigned} of {i.count} allocated · {i.skills} {i.duration}
          </p>
        )}
        <Countdown item={i} now={data.now} />
        {i.canShare && <SharePosition item={i} send={send} practice={!endpoint} />}
        {i.position && (
          <p>
            Responder GPS · {i.position.lat.toFixed(5)}, {i.position.lng.toFixed(5)} · {clock(i.position.at)}{' '}
            EAT
          </p>
        )}
        <p>Responder · {i.owner?.name || 'Unassigned'}</p>
        {i.status === 'Resolved' && (
          <section className="grid gap-3 rounded-xl border border-amber-300/25 bg-amber-300/5 p-4">
            <strong className="text-amber-200">Pending closure</strong>
            <p className="whitespace-pre-wrap">{i.timeline.findLast((t) => t.action === 'Resolve')?.text}</p>
            {i.allowed.includes('Issue resolved') ? (
              <>
                <p>Has the issue been resolved? Your answer is recorded in the history.</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="h-10 bg-emerald-700 text-white hover:bg-emerald-600"
                    onClick={() => submit('Issue resolved')}
                  >
                    <CircleCheck />
                    Issue resolved
                  </Button>
                  <Button
                    className="h-10 bg-rose-700 text-white hover:bg-rose-600"
                    onClick={() => submit('Issue still exists')}
                  >
                    <CircleX />
                    Issue still exists
                  </Button>
                </div>
                <p className="text-xs text-zinc-300">
                  Confirming allows staff to close this alert. Reporting an ongoing issue reopens it
                  immediately.
                </p>
              </>
            ) : (
              <p>
                {i.confirmedAt
                  ? 'Reporter confirmed the resolution. Awaiting staff closure.'
                  : 'Waiting for the original reporter to confirm the resolution.'}
              </p>
            )}
          </section>
        )}
        <div className="flex flex-wrap gap-2">
          {i.allowed
            .filter((a) => a !== 'Issue resolved' && a !== 'Issue still exists')
            .map((a) => (
              <Button
                key={a}
                variant={action === a ? 'default' : 'outline'}
                onClick={() => {
                  if (
                    [
                      'Message',
                      'Internal note',
                      'Assign',
                      'Hand over',
                      'Close with override',
                      'Allocate',
                      'Resolve',
                      'Reopen',
                      'Cancel',
                    ].includes(a)
                  )
                    choose(a);
                  else if (a !== 'Close' || confirm('Close this incident?')) void submit(a);
                }}
              >
                {a}
              </Button>
            ))}
        </div>
        {[
          'Message',
          'Internal note',
          'Assign',
          'Hand over',
          'Close with override',
          'Allocate',
          'Resolve',
          'Reopen',
          'Cancel',
        ].includes(action) && (
          <form
            key={action}
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                action === 'Close with override' &&
                !confirm(
                  'Close without reporter confirmation? The reason will be visible in the incident history.',
                )
              )
                return;
              const form = e.currentTarget,
                f = new FormData(form);
              if (
                await submit(action, {
                  text: f.get('text'),
                  target: f.get('target') ?? undefined,
                  count: f.has('count') ? Number(f.get('count')) : undefined,
                })
              ) {
                form.reset();
                choose('Message');
              }
            }}
          >
            {(action === 'Assign' || action === 'Hand over') && (
              <label>
                Assign responder
                <select required name="target">
                  <option value="">Select responder</option>
                  {data.contacts
                    .filter((c) => c.role !== 'Safeguarding')
                    .map((c) => (
                      <option key={c.id} value={c.id} disabled={!available(c)}>
                        {c.name} · {c.role} · {c.availability ?? 'Available'}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {action === 'Allocate' && (
              <label>
                Record confirmed staffing allocation (roster stays unchanged)
                <input type="number" name="count" min={1} max={(i.count ?? 0) - i.assigned} required />
              </label>
            )}
            <label>
              {action === 'Internal note'
                ? 'Internal note · staff only'
                : action === 'Message'
                  ? 'Message · shared with the reporter'
                  : action === 'Close with override'
                    ? 'Why could the reporter not be reached? This reason is recorded.'
                    : action + ' · reason or details'}
              <textarea
                name="text"
                rows={2}
                maxLength={2000}
                required={!['Assign', 'Allocate'].includes(action)}
              />
            </label>
            <Button className="w-fit" type="submit">
              {action === 'Message' ? 'Send message' : 'Confirm ' + action.toLowerCase()}
            </Button>
          </form>
        )}
        <h3 className="font-semibold">Incident history</h3>
        {[...i.timeline].reverse().map((t, n) => (
          <div className="border-l-2 border-[#e7c15a]/50 pl-3" key={n}>
            <strong>{t.action}</strong> · {t.by} <small className="text-zinc-400">{clock(t.at)} EAT</small>
            <p className="whitespace-pre-wrap">{t.text}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
