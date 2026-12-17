import { PhotoInput } from './photo';
import { useState } from 'react';
import {
  ShieldCheck,
  MapPin,
  Siren,
  HeartPulse,
  UsersRound,
  UserRound,
  MessageCircle,
  ShieldAlert,
} from 'lucide-react';
import { Card, CardHeader, CardContent, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  defaultSettings,
  priorities,
  options,
  sensitive,
  recipients,
  recipientLabels,
  type Recipient,
  type Board,
  type Priority,
} from '@/app/lib/alerts/model';
export type Send = (input: Record<string, unknown>) => Promise<boolean>;
const quick = [
  'Medical emergency',
  'Security threat',
  'Sexual harassment',
  'Overcrowding',
  'More volunteers needed',
  'Zone captain needed',
  'Supervisor needed',
  'General assistance',
];
const icons = [
  HeartPulse,
  ShieldAlert,
  ShieldCheck,
  UsersRound,
  UsersRound,
  UserRound,
  UserRound,
  MessageCircle,
];
export function Compose({
  data,
  send,
  practice,
  close,
}: {
  data: Board;
  send: Send;
  practice: boolean;
  close: () => void;
}) {
  const { actor, contacts, settings } = data;
  const [area, choose] = useState(actor.areas.find((t) => t.active)?.id ?? actor.areas[0]?.id);
  const space = actor.areas.find((t) => t.id === area);
  const [category, pick] = useState(''),
    [priority, set] = useState<Priority>('Normal'),
    [restricted, lock] = useState(false);
  const [target, aim] = useState<Recipient>();
  const [photo, attach] = useState<string | null>();
  const [point, pin] = useState<{ lat: number; lng: number }>(),
    [hint, info] = useState(''),
    [direct, contact] = useState(false);
  const [id] = useState(() => crypto.randomUUID());
  if (!space)
    return (
      <div>
        No event space is available. Contact the event desk directly. <Button onClick={close}>Back</Button>
      </div>
    );
  const config = settings[space.event] ?? defaultSettings;
  const choices = options(config);
  const type = choices.find((t) => t.label === category);
  const privateReport = sensitive(category) || restricted;
  const routes = recipients(actor.role, space, priority);
  const recipient = target && routes.includes(target) ? target : routes[0];
  const officers = contacts.filter(
    (c) => c.role === 'Safeguarding' && c.id !== actor.id && (priority !== 'Critical' || c.criticalCloser),
  );
  function select(value: string) {
    pick(value);
    if (value === 'Zone captain needed') aim('Zone captain');
    else if (value === 'Supervisor needed') aim('Supervisor');
    else if (category === 'Supervisor needed' || category === 'Zone captain needed') aim(undefined);
    if (sensitive(value)) lock(true);
    set(choices.find((t) => t.label === value)?.priority ?? 'Normal');
    contact(false);
  }
  function locate() {
    if (practice) {
      pin({ lat: 9.0241, lng: 38.8512 });
      info('Simulated AICC location');
      return;
    }
    if (!navigator.geolocation) return info('GPS unavailable. Enter a landmark instead.');
    info('Requesting a one-time location…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        pin({ lat: coords.latitude, lng: coords.longitude });
        info('Location attached · ±' + Math.round(coords.accuracy) + ' m');
      },
      () => info('Could not get GPS. Enter a location instead.'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          Report an incident
          <Button variant="outline" onClick={close}>
            Back
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (!type || photo === null) return;
            const body = {
              action: 'Send',
              photo,
              id,
              area,
              category,
              priority,
              details: f.get('details'),
              place: f.get('place'),
              point,
              confidential: privateReport,
              officer: privateReport ? String(f.get('officer') || '') : undefined,
              callback: f.has('callback'),
              recipient: privateReport ? undefined : recipient,
              direct: !privateReport && priority === 'Critical' && direct,
              ...(f.has('count')
                ? { count: Number(f.get('count')), skills: f.get('skills'), duration: f.get('duration') }
                : {}),
            };
            await send(body);
          }}
        >
          <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-rose-100">
            For immediate danger, contact emergency services directly. An alert may take time to reach staff.{' '}
            {!practice && config.phone && (
              <a className="underline" href={'tel:' + config.phone}>
                Call event desk {config.phone}
              </a>
            )}
          </p>
          {config.procedure && <p className="whitespace-pre-wrap">{config.procedure}</p>}
          <h3 className="alert-section-title">
            <span>1</span> What happened?
          </h3>
          <label>
            Event and space
            <select
              value={area}
              onChange={(e) => {
                choose(e.target.value);
                aim(undefined);
                contact(false);
                pin(undefined);
                info('');
              }}
            >
              {actor.areas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.shift || 'Off shift'}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {quick.map((label, n) => {
              const Icon = icons[n];
              return (
                <button
                  type="button"
                  className="quick"
                  key={label}
                  aria-pressed={label === category}
                  onClick={() => select(label)}
                >
                  <Icon
                    className={n < 2 ? 'text-rose-300' : n < 4 ? 'text-orange-300' : 'text-[#e7c15a]'}
                    size={21}
                  />
                  {label}
                </button>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Alert category
              <select required value={category} onChange={(e) => select(e.target.value)}>
                <option value="">Choose a category</option>
                {priorities.map((level) => (
                  <optgroup key={level} label={level}>
                    {choices
                      .filter((t) => t.priority === level)
                      .map((t) => (
                        <option key={t.label}>{t.label}</option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select
                value={priority}
                disabled={!type}
                onChange={(e) => {
                  set(e.target.value as Priority);
                  contact(false);
                  aim(undefined);
                }}
              >
                {priorities.map((level, i) => (
                  <option key={level} disabled={!!type && i > priorities.indexOf(type.priority)}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <h3 className="alert-section-title">
            <span>2</span> Who should receive it?
          </h3>
          <label className="tick">
            <input
              type="checkbox"
              checked={privateReport}
              disabled={sensitive(category)}
              onChange={(e) => lock(e.target.checked)}
            />
            Confidential safeguarding report
          </label>
          {privateReport ? (
            <div className="grid gap-2 rounded-xl border border-white/10 p-3">
              <p>
                This report includes your identity. Only you and the officer you select can open it. Choose
                someone who is not involved.
              </p>
              <label>
                Send to · Safeguarding officer
                <select required name="officer">
                  <option value="">Choose a trusted officer</option>
                  {officers.map((o) => (
                    <option value={o.id} key={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              {!officers.length && (
                <strong>No officer configured. Contact a trusted safeguarding officer directly.</strong>
              )}
              <label className="tick">
                <input type="checkbox" name="callback" />
                Request a private callback
              </label>
            </div>
          ) : (
            <fieldset className="grid gap-3 rounded-xl border border-amber-300/25 bg-amber-300/5 p-3">
              <legend className="px-1 font-semibold text-amber-200">Send to</legend>
              <div className="flex flex-wrap gap-2">
                {routes.map((route) => (
                  <label
                    key={route}
                    className={
                      'tick cursor-pointer rounded-lg border px-3 py-2 ' +
                      (route === recipient
                        ? 'border-amber-200 bg-amber-200/10 text-amber-100'
                        : 'border-white/15')
                    }
                  >
                    <input
                      className="accent-amber-300"
                      type="radio"
                      name="recipient"
                      value={route}
                      checked={route === recipient}
                      onChange={() => aim(route)}
                    />
                    {recipientLabels[route]}
                  </label>
                ))}
              </div>
              {actor.role === 'Volunteer' && !space.hasLeads && (
                <small>No leads assigned. This report goes to management.</small>
              )}
              {priority === 'Critical' && actor.role === 'Volunteer' && space.hasLeads && (
                <label className="tick">
                  <input type="checkbox" checked={direct} onChange={(e) => contact(e.target.checked)} />
                  Notify admins and super admins immediately too
                </label>
              )}
              <p className="text-xs text-zinc-300">
                {priority === 'Critical' && actor.role === 'Volunteer' && space.hasLeads
                  ? direct
                    ? 'Management included immediately.'
                    : 'Management joins after 60 seconds without acknowledgment.'
                  : 'Unanswered alerts escalate automatically.'}{' '}
                {['Medical emergency', 'Security threat', 'Physical violence'].includes(category) &&
                  'A designated specialist is also included when available.'}
              </p>
            </fieldset>
          )}
          <h3 className="alert-section-title">
            <span>3</span> Location and details
          </h3>
          <label>
            Location or landmark {privateReport || point ? '(optional)' : '(required unless using GPS)'}
            <input
              required={!privateReport && !point}
              name="place"
              placeholder="Hall B, entrance 2"
              maxLength={180}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (point) {
                  pin(undefined);
                  info('');
                } else locate();
              }}
            >
              <MapPin />
              {point ? 'Remove location' : practice ? 'Use practice GPS' : 'Share GPS once'}
            </Button>
            <span role="status">{hint}</span>
          </div>
          {category === 'More volunteers needed' && (
            <div className="grid gap-3 md:grid-cols-3">
              <label>
                Volunteers needed
                <input type="number" name="count" min={1} max={500} required defaultValue={1} />
              </label>
              <label>
                Skills
                <input name="skills" maxLength={100} />
              </label>
              <label>
                Duration
                <input name="duration" placeholder="1 hour" maxLength={60} />
              </label>
            </div>
          )}
          <PhotoInput onChange={attach} />
          <label>
            Details (optional)
            <textarea name="details" maxLength={3000} rows={3} />
          </label>
          <p className="text-zinc-300">
            {privateReport
              ? 'Private route · selected officer only'
              : 'Send to · ' +
                recipientLabels[recipient] +
                (direct && priority === 'Critical' ? ' + management' : '')}
          </p>
          {!type && <p className="text-amber-200">Choose an alert category in step 1 to continue.</p>}
          <Button
            type="submit"
            disabled={photo === null || !type || (privateReport && !officers.length)}
            className="h-12 bg-rose-700 text-white hover:bg-rose-600"
          >
            <Siren />
            {practice ? 'Send practice alert' : 'Send alert'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
