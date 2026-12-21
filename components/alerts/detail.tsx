import { Countdown, Ladder, SharePosition } from './operations';
import { nextStep } from './next-step';
import { CircleCheck, CircleX, ChevronDown, MessageCircle, MapPin } from 'lucide-react';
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
  const [act, choose] = useState<Action>();
  const action = act && i.allowed.includes(act) ? act : undefined;
  const step = nextStep(i);
  const primary = step.action;
  const confirming = primary === 'Issue resolved';
  const extras = i.allowed.filter((a) => a !== primary && a !== 'Issue still exists' && a !== 'Message');
  const direct = extras.filter(
    (a) => ['Request backup', 'Escalate', 'Reopen', 'Resolve'].includes(a) || extras.length === 1,
  );
  const more = extras.filter((a) => !direct.includes(a));
  function start(a: Action) {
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
    ) {
      choose(action === a ? undefined : a);
    } else if (a !== 'Close' || confirm('Close this incident?')) {
      void submit(a);
    }
  }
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
        <p className="font-medium">
          <MapPin size={16} className="mr-1 inline" /> {i.area.name} · {i.area.shift || 'Off shift'} ·{' '}
          {i.place} {i.point && [i.point.lat.toFixed(5), i.point.lng.toFixed(5)].join(', ')}
        </p>
        {i.phone && (
          <a className="text-[#e7c15a] underline" href={'tel:' + i.phone.replace(/[^+0-9]/g, '')}>
            Call reporter {i.phone}
          </a>
        )}
        {i.callback && <strong>Private callback requested</strong>}
        {i.details && <p className="whitespace-pre-wrap">{i.details}</p>}
        {i.count && (
          <p>
            Staffing · {i.assigned} of {i.count} allocated · {i.skills} {i.duration}
          </p>
        )}
        <Countdown item={i} now={data.now} />
        <Ladder item={i} now={data.now} />
        {i.canShare && <SharePosition item={i} send={send} practice={!endpoint} />}
        {i.position && (
          <p>
            Responder GPS · {i.position.lat.toFixed(5)}, {i.position.lng.toFixed(5)} · {clock(i.position.at)}{' '}
            EAT
          </p>
        )}
        <p>Responder · {i.owner?.name || 'Unassigned'}</p>
        <section className="alert-next" aria-label="Next step">
          <div aria-live="polite">
            <span className="alert-kicker">{primary ? 'Your next step' : step.label}</span>
            <p className="mt-1">{step.hint}</p>
          </div>
          {i.status === 'Resolved' && (
            <div className="rounded-xl border border-white/10 p-3">
              <strong>Resolution note</strong>
              <p className="mt-1 whitespace-pre-wrap">
                {i.timeline.findLast((t) => t.action === 'Resolve')?.text}
              </p>
            </div>
          )}
          {confirming ? (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="h-11 bg-emerald-700 text-white hover:bg-emerald-600"
                  onClick={() => submit('Issue resolved')}
                >
                  <CircleCheck /> Issue resolved
                </Button>
                {i.allowed.includes('Issue still exists') && (
                  <Button
                    className="h-11 bg-rose-700 text-white hover:bg-rose-600"
                    onClick={() => submit('Issue still exists')}
                  >
                    <CircleX /> Issue still exists
                  </Button>
                )}
              </div>
              <p className="text-xs text-zinc-300">
                Confirming lets staff close the alert. An ongoing issue reopens immediately. Your answer is
                recorded in the history.
              </p>
            </>
          ) : (
            primary && (
              <Button
                className="alert-primary"
                aria-expanded={
                  ['Resolve', 'Allocate', 'Close with override'].includes(primary)
                    ? action === primary
                    : undefined
                }
                onClick={() => start(primary)}
              >
                {step.label}
              </Button>
            )
          )}
          <div className="flex flex-wrap items-start gap-2">
            {i.allowed.includes('Message') && (
              <Button variant="outline" aria-expanded={action === 'Message'} onClick={() => start('Message')}>
                <MessageCircle /> Message
              </Button>
            )}
            {direct.map((a) => (
              <Button key={a} variant="outline" onClick={() => start(a)}>
                {a === 'Cancel' ? 'Cancel alert' : a}
              </Button>
            ))}
            {more.length > 0 && (
              <details className="alert-more" key={i.status}>
                <summary>
                  More actions <ChevronDown size={16} />
                </summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  {more.map((a) => (
                    <Button
                      key={a}
                      variant={action === a ? 'default' : 'outline'}
                      onClick={(e) => {
                        e.currentTarget.closest('details')!.open = false;
                        start(a);
                      }}
                    >
                      {a}
                    </Button>
                  ))}
                </div>
              </details>
            )}
          </div>
          {action && (
            <form
              key={action}
              aria-label={action}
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
                  choose(undefined);
                }
              }}
            >
              {(action === 'Assign' || action === 'Hand over') && (
                <label>
                  Assign responder
                  <select autoFocus required name="target">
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
                  <input
                    autoFocus
                    type="number"
                    name="count"
                    min={1}
                    max={(i.count ?? 0) - i.assigned}
                    required
                  />
                </label>
              )}
              <label>
                {action === 'Internal note'
                  ? 'Internal note · staff only'
                  : action === 'Message'
                    ? i.allowed.includes('Internal note')
                      ? 'Message to the reporter'
                      : 'Message to the response team'
                    : action === 'Close with override'
                      ? 'Why could the reporter not be reached? This reason is recorded.'
                      : action === 'Resolve'
                        ? 'What was done to resolve the issue?'
                        : action + ' · reason or details'}
                <textarea
                  autoFocus={!['Assign', 'Allocate', 'Hand over'].includes(action)}
                  name="text"
                  rows={2}
                  maxLength={2000}
                  required={!['Assign', 'Allocate'].includes(action)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button className="alert-primary" type="submit">
                  {action === 'Message' ? 'Send message' : 'Confirm ' + action.toLowerCase()}
                </Button>
                <Button variant="outline" type="button" onClick={() => choose(undefined)}>
                  Dismiss
                </Button>
              </div>
            </form>
          )}
        </section>
        {i.hasPhoto && (
          <Photo url={endpoint ? endpoint + '?photo=' + i.id : undefined} practicePhoto={i.practicePhoto} />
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
