'use client';
import { useEffect, useRef, useState } from 'react';
import { Siren, Timer, Volume2, VolumeX, Radio } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { availability, deadline, ladder, management, type Board, type View } from '@/app/lib/alerts/model';
import type { Send } from './compose';

export function Countdown({ item, now }: { item: View; now: number }) {
  const due = deadline(item);
  const [elapsed, tick] = useState(0);
  useEffect(() => {
    if (!due) return;
    const start = Date.now();
    tick(0);
    const timer = setInterval(() => tick(Date.now() - start), 1000);
    return () => clearInterval(timer);
  }, [now, due]);
  if (!due) return null;
  const left = due - now - elapsed,
    secs = Math.ceil(Math.abs(left) / 1000);
  return (
    <span
      className={
        'flex items-center gap-1 text-xs tabular-nums ' + (left <= 0 ? 'text-red-300' : 'text-amber-200')
      }
    >
      <Timer size={13} />
      {item.resolved ? 'Confirmation' : 'Response'} {left <= 0 ? 'overdue by' : 'due in'}{' '}
      {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
    </span>
  );
}

/** Who has the alert now, and who joins next if nobody responds. */
export function Ladder({ item, now }: { item: View; now: number }) {
  const [elapsed, tick] = useState(0);
  useEffect(() => {
    const start = Date.now();
    tick(0);
    const timer = setInterval(() => tick(Date.now() - start), 1000);
    return () => clearInterval(timer);
  }, [now]);
  const at = now + elapsed;
  const rungs = ladder(item, at);
  if (!rungs.length) return null;
  return (
    <section className="alert-ladder" aria-label="Who has this alert">
      <span className="alert-kicker">Who has this alert</span>
      <ol>
        {rungs.map((r) => {
          const secs = r.at ? Math.max(0, Math.ceil((r.at - at) / 1000)) : 0;
          return (
            <li key={r.role} data-state={r.state}>
              <span className="alert-ladder-dot" aria-hidden />
              <span className="font-medium">{r.label}</span>
              <span className="tabular-nums">
                {r.state === 'now'
                  ? 'Have it now'
                  : (r.state === 'next' ? 'Next, in ' : 'Join in ') +
                    Math.floor(secs / 60) +
                    ':' +
                    String(secs % 60).padStart(2, '0') +
                    ' if nobody responds'}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Sound({ count }: { count: number }) {
  const [on, toggle] = useState(false),
    audio = useRef<AudioContext | null>(null),
    last = useRef(count);
  function play() {
    const ac = audio.current;
    if (ac) {
      const wave = ac.createOscillator(),
        vol = ac.createGain();
      wave.frequency.value = 750;
      vol.gain.setValueAtTime(0.08, ac.currentTime);
      vol.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.36);
      wave.connect(vol).connect(ac.destination);
      wave.start();
      wave.stop(ac.currentTime + 0.37);
    }
    navigator.vibrate?.([120, 80, 120]);
  }
  useEffect(() => {
    if (on && count > last.current) play();
    last.current = count;
  }, [count, on]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={on}
      onClick={() => {
        if (!on) {
          if (window.AudioContext) {
            audio.current ??= new AudioContext();
            void audio.current.resume();
          }
          play();
        }
        toggle(!on);
      }}
    >
      {on ? <Volume2 /> : <VolumeX />}
      {on ? 'Sound & vibration on' : 'Enable sound & vibration'}
    </Button>
  );
}

export function QuickSOS({ data, send, practice }: { data: Board; send: Send; practice: boolean }) {
  const [space, choose] = useState(data.actor.areas.find((t) => t.active)?.id ?? data.actor.areas[0]?.id);
  const [place, enter] = useState(''),
    [progress, set] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    set(0);
  }
  useEffect(() => {
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      if (timer.current) clearInterval(timer.current);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, []);
  function start() {
    if (timer.current || !place.trim()) return;
    const start = Date.now();
    timer.current = setInterval(() => {
      const t = Date.now() - start;
      if (t < 3000) {
        set(t);
        return;
      }
      stop();
      void send({
        id: crypto.randomUUID(),
        action: 'Send',
        area: space,
        place,
        category: 'Immediate danger',
        priority: 'Critical',
      });
    }, 50);
  }
  return (
    <details
      className="rounded-xl border border-rose-400/30 bg-rose-500/5 p-3 print:hidden"
      onToggle={(e) => {
        if (!e.currentTarget.open) stop();
      }}
    >
      <summary className="cursor-pointer font-semibold text-rose-300">Quick SOS · Immediate danger</summary>
      <div className="mt-3 grid gap-3">
        <p>
          Contact emergency services directly in immediate danger. This sends a critical alert to your
          assigned response team. Release early to cancel.
        </p>
        <select
          aria-label="SOS space"
          value={space}
          onChange={(e) => {
            stop();
            choose(e.target.value);
          }}
        >
          {data.actor.areas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <input
          aria-label="SOS landmark"
          maxLength={180}
          placeholder="Enter your current location"
          value={place}
          onChange={(e) => {
            stop();
            enter(e.target.value);
          }}
        />
        <button
          type="button"
          className="flex h-12 touch-none select-none items-center justify-center gap-2 rounded-xl bg-red-700 font-bold text-white"
          disabled={!place.trim()}
          style={{
            backgroundImage: 'linear-gradient(to right,#991b1b ' + progress / 30 + '%,transparent 0)',
          }}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            start();
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
          onBlur={stop}
          onKeyDown={(e) => {
            if ([' ', 'Enter'].includes(e.key)) {
              e.preventDefault();
              if (!e.repeat) start();
            }
          }}
          onKeyUp={stop}
        >
          <Siren />
          {progress
            ? 'Keep holding · ' + Math.ceil(3 - progress / 1000) + 's'
            : 'Hold 3 seconds for ' + (practice ? 'practice SOS' : 'SOS')}
        </button>
      </div>
    </details>
  );
}

export function CoordinationPanel({ data, send, practice }: { data: Board; send: Send; practice: boolean }) {
  const { actor } = data;
  const [emergency, activate] = useState(false);
  const [area, choose] = useState(actor.areas[0]?.id);
  const target = actor.areas.find((a) => a.id === area);
  return (
    <div className="grid gap-3">
      {actor.role !== 'Volunteer' && actor.role !== 'Safeguarding' && (
        <label>
          My availability
          <select
            value={data.availability}
            onChange={(e) => void send({ action: 'Availability', status: e.target.value })}
          >
            {availability.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      )}
      {management(actor.role) && target && (
        <details className="rounded-xl border border-white/15 p-3">
          <summary className="cursor-pointer font-medium">
            Emergency broadcast {actor.role === 'Super admin' && '& event mode'}
          </summary>
          <form
            className="mt-3 grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (
                !confirm(
                  (practice ? 'Simulate' : 'Publish') +
                    ' this notice for ' +
                    (emergency ? 'the entire event' : 'this space') +
                    '?',
                )
              )
                return;
              if (
                await send({
                  action: 'Broadcast',
                  area,
                  emergency,
                  message: new FormData(form).get('message'),
                })
              )
                form.reset();
            }}
          >
            <label>
              Space
              <select value={area} onChange={(e) => choose(e.target.value)}>
                {actor.areas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            {actor.role === 'Super admin' && (
              <label className="tick">
                <input type="checkbox" checked={emergency} onChange={(e) => activate(e.target.checked)} />
                Activate emergency mode for the entire event
              </label>
            )}
            <label>
              Message for {emergency ? 'all event spaces' : target.name}
              <textarea required maxLength={420} name="message" rows={2} />
            </label>
            <p>
              Visible in the app for 30 minutes. Leave out personal information. Publishing replaces the
              previous notice for this audience.
            </p>
            <Button type="submit">
              <Radio />
              {practice ? 'Simulate broadcast' : 'Publish broadcast'}
            </Button>
          </form>
        </details>
      )}
    </div>
  );
}
export function Notices({ data, send }: { data: Board; send?: Send }) {
  return (
    <>
      {data.notices?.map((n) => (
        <div
          key={n.area ?? n.event}
          role="alert"
          className="grid gap-2 rounded-xl border border-red-400 bg-red-950 p-4 text-white"
        >
          <strong>
            {n.emergency ? 'Emergency mode · Event-wide' : 'Area broadcast'} · {n.by}
          </strong>
          <p className="whitespace-pre-wrap">{n.message}</p>
          {send && management(data.actor.role) && (!n.emergency || data.actor.role === 'Super admin') && (
            <Button
              variant="outline"
              className="w-fit"
              onClick={() =>
                void send({
                  action: 'Broadcast',
                  area: n.area ?? data.actor.areas.find((t) => t.event === n.event)?.id,
                  emergency: n.emergency,
                  end: true,
                })
              }
            >
              End notice
            </Button>
          )}
        </div>
      ))}
    </>
  );
}

export function SharePosition({ item, send, practice }: { item: View; send: Send; practice: boolean }) {
  const [on, set] = useState(false),
    [error, info] = useState('');
  const submit = useRef(send);
  useEffect(() => {
    submit.current = send;
  }, [send]);
  useEffect(() => {
    if (!on) return;
    let active = true,
      n = 0;
    const emit = (point: { lat: number; lng: number } | null) =>
      submit.current({ action: 'Position', id: item.id, cycle: item.cycle, point });
    function publish() {
      if (document.hidden) {
        set(false);
        return;
      }
      if (practice) {
        void emit({ lat: 9.0241 + (n++ % 5) * 0.00003, lng: 38.8511 });
        return;
      }
      if (!navigator.geolocation) {
        info('GPS unavailable');
        set(false);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (active) void emit({ lat: coords.latitude, lng: coords.longitude });
        },
        () => {
          if (active) {
            set(false);
            info('Location unavailable. Sharing stopped.');
          }
        },
        { timeout: 8000, maximumAge: 0 },
      );
    }
    publish();
    const t = setInterval(publish, 12000);
    const hide = () => {
      if (document.hidden) set(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      active = false;
      clearInterval(t);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [on, practice, item.id, item.cycle]);
  return (
    <div className="grid gap-2">
      <p>
        Share {practice ? 'simulated' : 'your'} location with authorized incident staff every 12 seconds while
        this screen is visible. Pins expire after 45 seconds.
      </p>
      <Button
        variant="outline"
        className="w-fit"
        onClick={() => {
          info('');
          if (on) void send({ action: 'Position', id: item.id, cycle: item.cycle, point: null });
          set(!on);
        }}
      >
        {on ? 'Stop sharing' : 'Share responder location'}
      </Button>
      {error}
    </div>
  );
}
