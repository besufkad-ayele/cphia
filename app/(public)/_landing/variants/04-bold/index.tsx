'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, CalendarCheck, Check, IdCard, Smartphone, Users } from 'lucide-react';
import { LandingLogo } from '../../LandingLogo';
import { useLandingActions } from '../../content';
import { eligibility, highlights, platform, reasons, recentWork, roles, stats, uReport } from '../../copy';

import './styles.css';

const WORDMARK = 'VOLUNTEER'.split('');
const WORDS = ['Ethiopia', 'Addis Ababa', 'the next summit', 'your community', 'Africa'];

const [BRAND, BRAND_SUB] = platform.name.split(' ');

const SERVE = 'Each event, you serve in a team with a lead.';

const FACTS = [...recentWork.map((w) => `${w.short}, ${w.when}, ${w.where}`), ...roles.map((role) => role.label)];

const STEPS = [
  { icon: Smartphone, title: 'Register on this device', text: 'Fill in the form right here, once. One registration, one device, one person.' },
  { icon: IdCard, title: 'Get your registration ID', text: 'Keep it. Come back any time with your ID and phone number to check your status.' },
  { icon: Users, title: 'Get placed', text: 'You are placed in a cohort, then a team, and given your shifts.' },
  { icon: CalendarCheck, title: 'Check in on the day', text: 'Check in when you arrive. Your shifts and hours are logged against your registration.' },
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

function UReportPanel({ onStatus }: { onStatus: () => void }) {
  return (
    <aside className="event" aria-label="About U-Report">
      <div className="event-head">
        <span className="live">
          <span className="dot" />
          U-Report Ethiopia
        </span>
      </div>
      <p className="event-count">
        <strong>{uReport.reporters}</strong>
        <span>{stats[0][0]}</span>
      </p>
      <dl className="event-facts">
        <div>
          <dt>SMS</dt>
          <dd>{uReport.sms}</dd>
        </div>
        <div>
          <dt>Telegram</dt>
          <dd className="mono">{uReport.telegram}</dd>
        </div>
      </dl>
      <button type="button" className="event-link" onClick={onStatus}>
        Check my status
        <ArrowRight size={18} strokeWidth={1.75} aria-hidden />
      </button>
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
          <a className="brand" href="#top" aria-label={`${platform.name}, back to top`}>
            <LandingLogo variant="mark-white" />
            <b>
              {BRAND}
              <span>{BRAND_SUB}</span>
            </b>
          </a>
          <nav className="nav" aria-label="Main">
            <a className="link" href="#work">Recent work</a>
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
            <img src={platform.heroImage} alt={platform.heroAlt} width={1600} height={1067} fetchPriority="high" />
          </div>
          <div className="wrap hero-body">
            <h1 id="v04-hero-title">
              <span className="sr-only">{platform.tagline}</span>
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
                  <span className="sr-only">for {WORDS.slice(0, -1).join(', ')} and {WORDS[WORDS.length - 1]}</span>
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
                <p className="hero-sub">{platform.intro}</p>
                {ctas}
              </div>
              <UReportPanel onStatus={goToStatus} />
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

        <div className="ticker" aria-label="Recent work and volunteer roles">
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
              <span className="kicker">About U-Report</span>
              <h2 className="h2 mask" id="v04-impact-title">
                <Line>Young people,</Line>
                <Line light>speaking up.</Line>
              </h2>
              <p className="lede">{uReport.about}</p>
            </div>
            <div className="stat stat-big rv">
              <span className="num">
                <span data-count={big.count}>{fmt(big.count)}</span>
                {big.suffix}
              </span>
              <span className="cap">{big.label}</span>
            </div>
            {rest.map((s, i) => (
              <div className={'stat rv stat-' + 'abc'[i]} key={s.label}>
                <span className="num">
                  <span data-count={s.count}>{fmt(s.count)}</span>
                  {s.suffix}
                </span>
                <span className="cap">{s.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="work" id="work" aria-labelledby="v04-work-title">
          <div className="wrap work-head rv">
            <span className="kicker">Recent work</span>
            <h2 className="h2 mask" id="v04-work-title">
              <Line>Where U-Reporters</Line>
              <Line light>have volunteered recently.</Line>
            </h2>
          </div>
          <ul className="work-list">
            {recentWork.map((w) => (
              <li className="job" key={w.short}>
                <img src={w.image} alt={w.imageAlt} width={1600} height={900} loading="lazy" decoding="async" />
                <div className="wrap job-in rv">
                  <h3>
                    <span className="job-short">{w.short}</span>
                    <span className="job-name">{w.name}</span>
                  </h3>
                  <p className="job-meta mono">
                    {w.when} · {w.where}
                  </p>
                  <p className="job-fact">{w.fact}</p>
                </div>
              </li>
            ))}
          </ul>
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
                  <Line>Register once.</Line>
                  <Line light>Show up on the day.</Line>
                </h2>
                <p>Four steps from this page to the event floor.</p>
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
              <span className="kicker">Why volunteer</span>
              <h2 className="h2 mask" id="v04-about-title">
                <Line>Give your time.</Line>
                <Line light>Get this back.</Line>
              </h2>
              <p className="lede">Here is what volunteering with U-Report gives you, event after event.</p>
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
                ? 'Register once, on this device, to join a volunteer cohort. Already applied? Check your status any time.'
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
                <LandingLogo variant="full" />
              </span>
              <p className="foot-theme">{platform.tagline}</p>
              <p className="foot-sub">
                {highlights[2].label} · Telegram <span className="mono">{uReport.telegram}</span>
              </p>
            </div>
            <div>
              <h4>Volunteers</h4>
              <ul>
                <li><a href="#work">Recent work</a></li>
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
            <span>{platform.name}</span>
            <a href="#top">Back to top</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
