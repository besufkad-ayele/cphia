'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, BadgeCheck, CalendarCheck, Check, IdCard, Smartphone } from 'lucide-react';
import { CphiaLogo } from '@/components/brand/cphia-logo';
import { event, eligibility, reasons, roles, stats, useLandingActions } from '../../content';

import './styles.css';

const WORDMARK = 'VOLUNTEER'.split('');
const WORDS = [event.name, 'Africa’s health security', 'health sovereignty', 'the continent'];

/* 23 Nov 2026 09:00 in Addis (EAT, UTC+3), and the end of 27 Nov there. */
const OPENS = Date.parse('2026-11-23T09:00:00+03:00');
const CLOSES = Date.parse('2026-11-28T00:00:00+03:00');

const SERVE = `Serve in ${event.city.split(',')[0]}, 21–27 November 2026.`;

const FACTS = [
  event.dates,
  `${event.venue}, ${event.city}`,
  `Theme: ${event.theme}`,
  `Hosted by ${event.hosts}`,
  event.edition,
  ...roles.map((role) => role.label),
];

const STEPS = [
  { icon: Smartphone, title: 'Register on this device', text: 'Fill in the form right here. One registration, one device, one person.' },
  { icon: IdCard, title: 'Get your registration ID', text: 'You get an ID when you finish. Keep it. You need it to check where you stand.' },
  { icon: BadgeCheck, title: 'Check your status', text: 'Come back any time with your registration ID and phone number to see your application.' },
  { icon: CalendarCheck, title: 'Serve 21–27 Nov in Addis', text: `Join the volunteer team at the ${event.venue} for the week of the conference.` },
];

/* "30,000+" -> 30000 and "+" so the number can count up and keep its suffix. */
const STATS = stats.map(([label, value]) => ({
  label,
  count: Number(value.replace(/[^\d]/g, '')),
  suffix: value.replace(/[\d,]/g, ''),
}));

/* Letters in nowrap groups per word, so the swap can stagger them and lines still break between words. */
function letters(text: string) {
  let c = 0;
  return text.split(' ').map((part, k) => (
    <span className="wd" key={k}>
      {k > 0 ? ' ' : null}
      {part.split('').map((ch, j) => (
        <span className="ch" style={vars({ '--c': c++ })} key={j}>
          {ch}
        </span>
      ))}
    </span>
  ));
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const vars = (o: Record<string, string | number>) => o as CSSProperties;
const pad = (n: number) => String(n).padStart(2, '0');

function motionOff() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/* One masked line of a section heading; the text rises into view once the heading is revealed. */
function Line({ children, light }: { children: ReactNode; light?: boolean }) {
  return (
    <span className="ln">
      <span className={light ? 'light' : undefined}>{children}</span>
    </span>
  );
}

function EventPanel() {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const clock =
    now === null
      ? '--:--'
      : new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Addis_Ababa' }) + ' EAT';
  const phase = now === null || now < OPENS ? 'before' : now < CLOSES ? 'during' : 'after';
  const left = now === null ? 0 : Math.max(0, OPENS - now);
  const parts = [
    ['days', Math.floor(left / 86400000)],
    ['hrs', Math.floor(left / 3600000) % 24],
    ['min', Math.floor(left / 60000) % 60],
    ['sec', Math.floor(left / 1000) % 60],
  ] as const;

  return (
    <aside className="event" aria-label="Conference dates and countdown">
      <div className="event-head">
        <span className="live">
          <span className={'dot' + (phase === 'during' ? ' ping' : '')} />
          {phase === 'during' ? 'Happening now' : phase === 'after' ? 'CPHIA 2026 has ended' : 'Opening day in'}
        </span>
        <span className="mono">{clock}</span>
      </div>
      {phase === 'before' ? (
        <div className="count" role="timer" aria-live="off">
          {parts.map(([unit, value]) => (
            <div key={unit}>
              <strong>{now === null ? '--' : unit === 'days' ? value : pad(value)}</strong>
              <span>{unit}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="event-note">
          {phase === 'during'
            ? `The conference is on at the ${event.venue} until 27 November.`
            : 'Thank you to everyone who served. Already applied? Your status is still there to check.'}
        </p>
      )}
      <dl className="event-facts">
        <div>
          <dt>Dates</dt>
          <dd>{event.dates}</dd>
        </div>
        <div>
          <dt>Venue</dt>
          <dd>
            {event.venue}, {event.city}
          </dd>
        </div>
      </dl>
    </aside>
  );
}

export default function Variant() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  /* Until the registration check answers, CTA slots hold their space but stay invisible. */
  const slot = registrationKnown ? {} : { 'aria-hidden': true };
  const pending = registrationKnown ? '' : ' pending';
  const root = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const howRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);

  const [solid, setSolid] = useState(false);
  const [word, setWord] = useState({ cur: 0, prev: -1 });
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (motionOff()) return;
    const html = document.documentElement;
    const prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'smooth';
    return () => {
      html.style.scrollBehavior = prev;
    };
  }, []);

  /* Rotating word under the wordmark: one pass through the words, then rest on the first */
  useEffect(() => {
    if (motionOff()) return;
    let step = 0;
    let t = 0;
    const tick = () => {
      if (document.hidden) return;
      step += 1;
      setWord((w) => ({ cur: step % WORDS.length, prev: w.cur }));
      if (step < WORDS.length) t = window.setTimeout(tick, 2800);
    };
    const onVisible = () => {
      clearTimeout(t);
      if (!document.hidden && step < WORDS.length) t = window.setTimeout(tick, 2800);
    };
    t = window.setTimeout(tick, 2800);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  /* Header goes solid once the hero scrolls away */
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    const io = new IntersectionObserver((e) => setSolid(!e[0].isIntersecting), { rootMargin: '-70px 0px 0px 0px' });
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  /* Reveal on scroll, with count-up on the stats */
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = motionOff();
    const frames = new Set<number>();
    el.classList.add('js');

    const countUp = (n: HTMLElement) => {
      const target = Number(n.dataset.count);
      if (reduced) {
        n.textContent = fmt(target);
        return;
      }
      const t0 = performance.now();
      const step = (time: number) => {
        const p = Math.min(1, (time - t0) / 1600);
        n.textContent = fmt(target * (1 - Math.pow(1 - p, 4)));
        if (p < 1) frames.add(requestAnimationFrame(step));
        else n.parentElement?.classList.add('landed');
      };
      step(t0);
    };

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          en.target.classList.add('in');
          const n = en.target.querySelector<HTMLElement>('[data-count]');
          if (n) countUp(n);
          io.unobserve(en.target);
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
    );
    el.querySelectorAll('.rv, .mask').forEach((r) => io.observe(r));

    return () => {
      io.disconnect();
      frames.forEach(cancelAnimationFrame);
      el.querySelectorAll<HTMLElement>('[data-count]').forEach((n) => {
        n.textContent = fmt(Number(n.dataset.count));
      });
      el.classList.remove('js');
    };
  }, []);

  /* Horizontal scroll story */
  useEffect(() => {
    const how = howRef.current;
    const track = trackRef.current;
    const bar = barRef.current;
    if (!how || !track || !bar) return;

    if (motionOff()) {
      how.classList.add('static');
      return () => how.classList.remove('static');
    }

    /* The section's height comes from CSS (svh + --dist), so only the track distance is measured here,
       and only when the width changes: height-only resizes are the mobile URL bar. */
    const sticky = track.parentElement as HTMLElement;
    let dist = 0;
    let width = -1;
    let raf = 0;
    let alive = true;
    const update = () => {
      raf = 0;
      const r = how.getBoundingClientRect();
      const span = how.offsetHeight - sticky.offsetHeight;
      const p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
      track.style.transform = `translate3d(${(-p * dist).toFixed(1)}px,0,0)`;
      bar.style.transform = `scaleX(${p.toFixed(4)})`;
    };
    const size = (force?: unknown) => {
      if (!alive || (force !== true && window.innerWidth === width)) return;
      width = window.innerWidth;
      dist = Math.max(0, track.scrollWidth - width);
      update();
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', size);
    document.fonts?.ready.then(() => size(true));
    size(true);

    return () => {
      alive = false;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', size);
      if (raf) cancelAnimationFrame(raf);
      track.style.transform = '';
      bar.style.transform = '';
    };
  }, []);

  const [big, ...rest] = STATS;

  const ctas = registrationOpen ? (
    <div className={'ctas' + pending} {...slot}>
      <button type="button" className="btn btn-gold" onClick={goToRegister}>
        Apply to volunteer
        <ArrowRight size={20} strokeWidth={1.75} aria-hidden />
      </button>
      <button type="button" className="btn btn-ghost" onClick={goToStatus}>
        <span className="lbl">Already applied? Check status</span>
        <ArrowRight size={20} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  ) : (
    <div className="ctas">
      <button type="button" className="btn btn-gold" onClick={goToStatus}>
        Check application status
        <ArrowRight size={20} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );

  return (
    <div className="v-04" ref={root}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700;800;900&family=Geist+Mono&display=swap"
        precedence="default"
      />

      <header className={'site-head' + (solid ? ' solid' : '')} id="top">
        <div className="wrap head-in">
          <a className="brand" href="#top" aria-label="CPHIA 2026 volunteers, back to top">
            <CphiaLogo variant="mark" priority alt="" />
            <b>
              {event.name}
              <span>Volunteers</span>
            </b>
          </a>
          <nav className="nav" aria-label="Main">
            <a className="link" href="#roles">Roles</a>
            <a className="link" href="#how">How it works</a>
            <a className="link" href="#apply">Who can apply</a>
            <button type="button" className="link-btn" onClick={goToStatus}>
              Status
            </button>
            {registrationOpen ? (
              <button type="button" className={'btn btn-gold' + pending} onClick={goToRegister} {...slot}>
                Register
              </button>
            ) : null}
          </nav>
        </div>
      </header>

      <main>
        <section className="hero" aria-labelledby="v04-hero-title" ref={heroRef}>
          <div className="hero-photo">
            <img src={event.heroImage} alt="" width={1600} height={1067} fetchPriority="high" />
          </div>
          <div className="wrap hero-body">
            <h1 id="v04-hero-title">
              <span className="sr-only">Volunteer at {event.name}</span>
              <span className="wordmark" aria-hidden="true">
                {WORDMARK.map((ch, i) => (
                  <span className="l" style={vars({ '--i': i })} key={i}>
                    <i>{ch}</i>
                  </span>
                ))}
              </span>
            </h1>
            <div className="hero-grid">
              <div>
                <p className="for">
                  <span className="sr-only">for {event.name} and Africa’s health security</span>
                  <span aria-hidden="true">
                    for{' '}
                    <span className="rot">
                      {WORDS.map((w, i) => (
                        <span className={'w' + (i === word.cur ? ' on' : i === word.prev ? ' was' : '')} key={w}>
                          {letters(w)}
                        </span>
                      ))}
                    </span>
                  </span>
                </p>
                <p className="hero-sub">
                  Join {event.hosts} in welcoming {stats[0][1]} health leaders to {event.city.split(',')[0]},{' '}
                  {event.dates}.
                </p>
                {ctas}
              </div>
              <EventPanel />
            </div>
          </div>

          <div className="wave" aria-hidden="true">
            <svg className="w1" viewBox="0 0 2880 120" preserveAspectRatio="none">
              <defs>
                <linearGradient id="v04-gw" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0" style={{ stopColor: 'var(--bronze)' }} />
                  <stop offset=".25" style={{ stopColor: 'var(--gold)' }} />
                  <stop offset=".5" style={{ stopColor: 'var(--bronze)' }} />
                  <stop offset=".75" style={{ stopColor: 'var(--gold)' }} />
                  <stop offset="1" style={{ stopColor: 'var(--bronze)' }} />
                </linearGradient>
              </defs>
              <path fill="url(#v04-gw)" fillOpacity=".5" d="M0 52 Q180 10 360 52 T720 52 T1080 52 T1440 52 T1800 52 T2160 52 T2520 52 T2880 52 V120 H0 Z" />
            </svg>
            <svg className="w3" viewBox="0 0 2880 120" preserveAspectRatio="none">
              <path fill="none" style={{ stroke: 'var(--gold)' }} strokeWidth="2" d="M0 62 Q180 28 360 62 T720 62 T1080 62 T1440 62 T1800 62 T2160 62 T2520 62 T2880 62" />
            </svg>
            <svg className="w2" viewBox="0 0 2880 120" preserveAspectRatio="none">
              <path style={{ fill: 'var(--cream)' }} d="M0 86 Q240 58 480 86 T960 86 T1440 86 T1920 86 T2400 86 T2880 86 V120 H0 Z" />
            </svg>
          </div>
        </section>

        <div className="ticker" aria-label="CPHIA 2026 at a glance">
          <div className="ticker-label">
            <span className="dot" />
            <span className="txt">At a glance</span>
          </div>
          <div className="ticker-track">
            {[false, true].map((dup) =>
              FACTS.map((fact, i) => (
                <span className="ticker-item" aria-hidden={dup || undefined} key={(dup ? 'b' : 'a') + i}>
                  {fact}
                </span>
              )),
            )}
          </div>
        </div>

        <section className="impact" aria-labelledby="v04-impact-title">
          <div className="wrap impact-grid">
            <div className="impact-intro rv">
              <span className="kicker">{event.dates}</span>
              <h2 className="h2 mask" id="v04-impact-title">
                <Line>One week.</Line>
                <Line light>A whole continent.</Line>
              </h2>
              <p className="lede">
                CPHIA 2026 brings Africa&apos;s public health community to Addis Ababa. Volunteers are the people who make
                the week run.
              </p>
            </div>
            <div className="stat stat-big rv">
              <span className="num">
                <span data-count={big.count}>{fmt(big.count)}</span>
                {big.suffix}
              </span>
              <span className="cap">{big.label.toLowerCase()} expected at the {event.venue}</span>
            </div>
            {rest.map((s, i) => (
              <div className={'stat rv stat-' + 'abc'[i]} key={s.label}>
                <span className="num">
                  <span data-count={s.count}>{fmt(s.count)}</span>
                  {s.suffix}
                </span>
                <span className="cap">{s.label === 'Volunteer team' ? 'volunteers on the team' : s.label.toLowerCase()}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="roles" id="roles" aria-labelledby="v04-roles-title">
          <div className="wrap roles-grid">
            <div className="roles-side rv">
              <span className="kicker">Volunteer roles</span>
              <h2 className="h2 mask" id="v04-roles-title">
                <Line>Five ways</Line>
                <Line light>to show up.</Line>
              </h2>
              <figure className="preview" aria-hidden="true">
                <span className="preview-n mono">
                  {pad(active + 1)} / {pad(roles.length)}
                </span>
                <span className="stack">
                  {roles.map((role, i) => {
                    const Icon = role.icon;
                    return <Icon className={'preview-icon' + (i === active ? ' on' : '')} strokeWidth={1.75} key={role.label} />;
                  })}
                </span>
                <figcaption>
                  <span className="stack">
                    {roles.map((role, i) => (
                      <strong className={i === active ? 'on' : undefined} key={role.label}>
                        {role.label}
                      </strong>
                    ))}
                  </span>
                  <span>{SERVE}</span>
                </figcaption>
              </figure>
            </div>
            <ol className="role-list rv">
              {roles.map((role, i) => {
                const Icon = role.icon;
                return (
                  <li key={role.label} className={'role' + (active === i ? ' active' : '')}>
                    <button
                      type="button"
                      aria-pressed={active === i}
                      onClick={() => setActive(i)}
                      onFocus={() => setActive(i)}
                    >
                      <span className="n mono">{pad(i + 1)}</span>
                      <span className="ic">
                        <Icon size={24} strokeWidth={1.75} aria-hidden />
                      </span>
                      <span className="t">{role.label}</span>
                    </button>
                    <div className="role-panel">
                      <div>
                        <Icon className="role-panel-icon" strokeWidth={1.75} aria-hidden />
                        <p>
                          Role {pad(i + 1)} of {pad(roles.length)}. {SERVE}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section className="how" id="how" aria-labelledby="v04-how-title" ref={howRef}>
          <div className="how-sticky">
            <div className="how-track" ref={trackRef}>
              <div className="how-intro">
                <span className="kicker">How it works</span>
                <h2 className="h2 mask" id="v04-how-title">
                  <Line>Register now.</Line>
                  <Line light>Serve in November.</Line>
                </h2>
                <p>Four steps from this page to the conference floor.</p>
              </div>
              {STEPS.map((step, i) => {
                const Icon = step.icon;
                return (
                  <article className="step" key={step.title}>
                    <span className="big" aria-hidden="true">
                      {pad(i + 1)}
                    </span>
                    <span className="step-icon" aria-hidden="true">
                      <Icon size={24} strokeWidth={1.75} />
                    </span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="how-progress" aria-hidden="true">
              <i ref={barRef} />
            </div>
          </div>
        </section>

        <section className="about" id="apply" aria-labelledby="v04-about-title">
          <div className="wrap about-grid">
            <div className="rv">
              <span className="kicker">{event.edition}</span>
              <h2 className="h2 mask" id="v04-about-title">
                <Line>Africa&apos;s health security</Line>
                <Line light>and sovereignty.</Line>
              </h2>
              <p className="lede">
                That is the theme of CPHIA 2026, hosted by {event.hosts}. Here is what volunteering gives you back.
              </p>
              <ul className="reasons">
                {reasons.map((reason) => {
                  const Icon = reason.icon;
                  return (
                    <li key={reason.title}>
                      <Icon size={20} strokeWidth={1.75} aria-hidden />
                      <div>
                        <b>{reason.title}</b>
                        <span>{reason.text}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="checklist rv">
              <div className="checklist-head">
                <h3>Who can apply</h3>
                <p>All four need to be true.</p>
              </div>
              <ul>
                {eligibility.map((item, k) => (
                  <li key={item} style={vars({ '--k': k })}>
                    <span className="tick">
                      <Check size={16} strokeWidth={1.75} aria-hidden />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="final" id="join" aria-labelledby="v04-final-title">
          <div className="wrap">
            <h2 className={'h2 mask' + pending} id="v04-final-title">
              <Line>{registrationOpen ? 'Ready to represent Ethiopia and the continent?' : 'Registration is closed.'}</Line>
            </h2>
            <p className={'lede rv' + pending} {...slot}>
              {registrationOpen
                ? 'Register once, on this device, to join the CPHIA-26 volunteer cohort. Already applied? Check your status any time.'
                : 'We are no longer accepting new volunteer applications. Already applied? Check your status with your registration ID and phone number.'}
            </p>
            <div className="rv">{ctas}</div>
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="wrap">
          <div className="foot-grid">
            <div>
              <span className="foot-plate">
                <CphiaLogo variant="full" />
              </span>
              <p className="foot-theme">{event.theme}</p>
              <p className="foot-sub">
                {event.dates} · {event.venue}, {event.city}
              </p>
            </div>
            <div>
              <h4>Volunteers</h4>
              <ul>
                <li><a href="#roles">Roles</a></li>
                <li><a href="#how">How it works</a></li>
                <li><a href="#apply">Who can apply</a></li>
              </ul>
            </div>
            <div>
              <h4>Your application</h4>
              <ul>
                {registrationOpen ? (
                  <li className={pending.trim() || undefined} {...slot}>
                    <button type="button" onClick={goToRegister}>Register</button>
                  </li>
                ) : null}
                <li>
                  <button type="button" onClick={goToStatus}>Check status</button>
                </li>
              </ul>
            </div>
          </div>
          <div className="foot-base">
            <span>{event.name} volunteer programme</span>
            <a href="#top">Back to top</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
