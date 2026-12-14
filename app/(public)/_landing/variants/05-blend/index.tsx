'use client';

/* 05 Blend: a page assembled from the other variants. Each borrowed section
 * sits inside its source variant's scope class (.v-04, .v-02, .v-01, .cur),
 * so it keeps that variant's own CSS; ./styles.css pins one palette and one
 * set of faces across all of them.
 *
 *   hero, ticker, recent work, final, footer   04 bold (hero photos from current)
 *                                               headings everywhere in 02 soft's voice
 *   young people speaking, how it works, why    02 soft
 *   five roles                                  01 origins, opened on hover
 *   how far one volunteer goes                  current */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Check, Smartphone } from 'lucide-react';
import { LandingLogo } from '../../LandingLogo';
import { useLandingActions } from '../../content';
import { hero, platform, reasons, recentWork, roles, stats, uReport } from '../../copy';
import { HeroBackdrop } from '../../current-hero';
import { VolunteerWeb } from '../../current-web';

import '../../current.css';
import '../04-bold/styles.css';
import '../02-soft/styles.css';
import '../01-origins/styles.css';
import './styles.css';

const WORDMARK = 'VOLUNTEER'.split('');
const WORDS = ['Ethiopia', 'Addis Ababa', 'the next summit', 'your community', 'Africa'];
const [BRAND, BRAND_SUB] = platform.name.split(' ');
const FACTS = [...recentWork.map((w) => `${w.short}, ${w.when}, ${w.where}`), ...roles.map((role) => role.label)];

const STEPS = [
  { h: 'Register on this device', p: 'Fill in your name, phone number and 16-digit FAN, then add a passport-style photo for your volunteer ID.' },
  { h: 'One device, one person', p: 'Each phone holds one volunteer registration. Confirm the details are yours before you submit.' },
  { h: 'Keep your registration ID', p: 'You get a registration ID. Use it with your phone number to check your status, which reads under review at first.' },
  { h: 'Join a cohort, then check in', p: 'Once approved, you are placed in a cohort with a team and shifts. Check in on the day and your hours are logged.' },
];
/* soft cycled the phone every 3.4s; slower here so each screen can be read */
const CYCLE_MS = 6000;

const ROLE_COPY = [
  'Be the first face guests meet. Help them get registered and accredited so they can get inside.',
  'Keep sessions and panels running on time, from the hall doors to the speaker seats.',
  'Work alongside the protocol team to receive and guide VIPs and official delegations.',
  'Support the media and digital team as the event is reported to the country and beyond.',
  'Help guests find their way around the venue, from the gate to the right hall.',
];
const ROLE_TONES = ['var(--forest)', 'var(--green)', 'var(--bronze)', 'var(--forest-950)', 'var(--crimson)'];

/* "30,000+" -> 30000 and "+" so the number can count up and keep its suffix */
const STATS = stats.map(([label, value]) => ({
  label,
  count: Number(value.replace(/[^\d]/g, '')),
  suffix: value.replace(/[\d,]/g, ''),
}));

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const vars = (o: Record<string, string | number>) => o as CSSProperties;
const pad = (n: number) => String(n).padStart(2, '0');

function motionOff() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/* Letters in nowrap groups per word, so the swap can stagger them and lines still break between words */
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

function StatNum({ count, suffix }: { count: number; suffix: string }) {
  return (
    <div className="num">
      <span data-count={count}>{fmt(count)}</span>
      {suffix ? <span className="sfx">{suffix}</span> : null}
    </div>
  );
}

function RoleStrips({ registrationOpen, held, onApply, onStatus }: {
  registrationOpen: boolean;
  held: boolean;
  onApply: () => void;
  onStatus: () => void;
}) {
  const [open, setOpen] = useState(0);
  const cta = registrationOpen ? 'Apply to volunteer' : 'Registration closed. Check your status';

  return (
    <div className="acc">
      {roles.map((role, i) => {
        const Icon = role.icon;
        const id = `v05-role-${i}`;
        return (
          <div
            key={role.label}
            className={i === open ? 'acc-item open' : 'acc-item'}
            style={vars({ '--c': ROLE_TONES[i] })}
            onMouseEnter={() => setOpen(i)}
          >
            <button type="button" className="acc-strip" aria-expanded={i === open} aria-controls={id} onClick={() => setOpen(i)} onFocus={() => setOpen(i)}>
              <span className="strip-n" aria-hidden="true">{pad(i + 1)}</span>
              <Icon className="strip-icon" strokeWidth={1.75} aria-hidden="true" />
              <span className="strip-label">{role.label}</span>
            </button>
            <div className="acc-body" id={id}>
              <span className="acc-art" aria-hidden="true">
                <i className="acc-ring" />
                <Icon className="acc-art-icon" strokeWidth={1} />
              </span>
              <span className="acc-badge" aria-hidden="true">
                <Icon size={22} strokeWidth={1.75} />
                <span>Role {pad(i + 1)} of {pad(roles.length)}</span>
              </span>
              <h3>{role.label}</h3>
              <p>{ROLE_COPY[i]}</p>
              <button
                type="button"
                className={held ? 'acc-foot pending' : 'acc-foot'}
                aria-hidden={held || undefined}
                onClick={registrationOpen ? onApply : onStatus}
              >
                <span className="round" aria-hidden="true">
                  <ArrowRight size={20} strokeWidth={1.75} />
                </span>
                <span className="acc-label">{cta}</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Variant() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  const slot = registrationKnown ? {} : { 'aria-hidden': true };
  const pending = registrationKnown ? '' : ' pending';
  const held = !registrationKnown;

  const root = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const phoneCol = useRef<HTMLDivElement>(null);
  const picked = useRef(false);
  const syncCycle = useRef(() => {});
  const [solid, setSolid] = useState(false);
  const [word, setWord] = useState({ cur: 0, prev: -1 });
  const [step, setStep] = useState(1);
  const [stacked, setStacked] = useState(false);

  /* Rotating word under the wordmark: one pass through the words, then rest on the first */
  useEffect(() => {
    if (motionOff()) return;
    let n = 0;
    let t = 0;
    const tick = () => {
      if (document.hidden) return;
      n += 1;
      setWord((w) => ({ cur: n % WORDS.length, prev: w.cur }));
      if (n < WORDS.length) t = window.setTimeout(tick, 2800);
    };
    const onVisible = () => {
      clearTimeout(t);
      if (!document.hidden && n < WORDS.length) t = window.setTimeout(tick, 2800);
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
    const io = new IntersectionObserver((e) => setSolid(!e[0].isIntersecting), { rootMargin: '-70px 0px 0px 0px' });
    io.observe(heroRef.current!);
    return () => io.disconnect();
  }, []);

  /* Reveals for both source vocabularies (bold .rv, soft .reveal), with count-up on the stat tiles */
  useEffect(() => {
    const el = root.current!;
    const reduced = motionOff();
    const frames = new Set<number>();
    const timers = new Set<number>();
    const scopes = el.querySelectorAll('.v-04, .v-02');
    scopes.forEach((s) => s.classList.add(s.classList.contains('v-04') ? 'js' : 'is-ready'));
    const tiles = Array.from(el.querySelectorAll<HTMLElement>('.tile'));

    /* Each tile counts once it has landed, one after another; its bar fills with the count
       and the suffix pops when it lands. */
    const countUp = (tile: HTMLElement) => {
      const n = tile.querySelector<HTMLElement>('[data-count]');
      if (!n || reduced) return;
      const target = Number(n.dataset.count);
      n.textContent = '0';
      tile.style.setProperty('--p', '0');
      const start = () => {
        const t0 = performance.now();
        const tick = (time: number) => {
          const p = Math.min(1, Math.max(0, (time - t0) / 1600));
          const e = 1 - Math.pow(1 - p, 3);
          n.textContent = fmt(target * e);
          tile.style.setProperty('--p', e.toFixed(3));
          if (p < 1) frames.add(requestAnimationFrame(tick));
          else tile.classList.add('landed');
        };
        frames.add(requestAnimationFrame(tick));
      };
      timers.add(window.setTimeout(start, 450 + tiles.indexOf(tile) * 160));
    };

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          en.target.classList.add('in');
          if (en.target.classList.contains('tile')) countUp(en.target as HTMLElement);
          io.unobserve(en.target);
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
    );
    el.querySelectorAll('.rv, .reveal').forEach((r) => {
      if (reduced) r.classList.add('in');
      else io.observe(r);
    });

    return () => {
      io.disconnect();
      frames.forEach(cancelAnimationFrame);
      timers.forEach(clearTimeout);
      el.querySelectorAll<HTMLElement>('[data-count]').forEach((n) => {
        n.textContent = fmt(Number(n.dataset.count));
      });
      tiles.forEach((t) => {
        t.classList.remove('landed');
        t.style.removeProperty('--p');
      });
      scopes.forEach((s) => s.classList.remove('js', 'is-ready'));
    };
  }, []);

  /* Journey: on wide screens the step in the middle of the screen drives the phone;
     stacked layouts cycle the phone while it is on screen, until someone picks a screen */
  useEffect(() => {
    const el = root.current!;
    const mq = window.matchMedia('(max-width:960px)');
    let visible = false;
    let cycle: number | undefined;
    const sync = () => {
      const run = mq.matches && visible && !picked.current && !motionOff();
      if (run && cycle === undefined) {
        cycle = window.setInterval(() => {
          if (!document.hidden) setStep((n) => (n % 4) + 1);
        }, CYCLE_MS);
      } else if (!run && cycle !== undefined) {
        clearInterval(cycle);
        cycle = undefined;
      }
    };
    syncCycle.current = sync;

    const stepIO = new IntersectionObserver(
      (entries) => {
        if (mq.matches) return;
        entries.forEach((en) => {
          if (en.isIntersecting) setStep(Number((en.target as HTMLElement).dataset.step));
        });
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    el.querySelectorAll('.journey .step').forEach((s) => stepIO.observe(s));

    const colIO = new IntersectionObserver(
      ([en]) => {
        visible = en.isIntersecting;
        sync();
      },
      { threshold: 0.4 },
    );
    colIO.observe(phoneCol.current!);

    const applyLayout = () => {
      setStacked(mq.matches);
      setStep(1);
      sync();
    };
    mq.addEventListener('change', applyLayout);
    applyLayout();
    return () => {
      stepIO.disconnect();
      colIO.disconnect();
      clearInterval(cycle);
      mq.removeEventListener('change', applyLayout);
    };
  }, []);

  const pickScreen = (n: number) => {
    picked.current = true;
    syncCycle.current();
    setStep(n);
  };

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

  const [heroStat, ...restStats] = STATS;

  return (
    <div className="v-05" ref={root}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..400&family=Geist:wght@300..900&family=Geist+Mono&family=Plus+Jakarta+Sans:wght@400..700&display=swap"
        precedence="default"
      />

      <div className="v-04 b-top">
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
              <a className="link" href="#roles">Roles</a>
              <a className="link" href="#how">How it works</a>
              <a className="link" href="#why">Why volunteer</a>
              <a className="link" href="#work">Recent work</a>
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

        <section className="hero" aria-labelledby="v05-hero-title" ref={heroRef}>
          <div className="hero-photo">
            <HeroBackdrop mode="sequence" photos={hero.photos} video={hero.video.src} />
          </div>
          <div className="wrap hero-body">
            <h1 id="v05-hero-title">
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
                <p className="hero-sub">{hero.line}</p>
                {ctas}
              </div>
            </div>
          </div>

          <div className="wave" aria-hidden="true">
            <svg className="w1" viewBox="0 0 2880 120" preserveAspectRatio="none">
              <defs>
                <linearGradient id="v05-gw" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0" style={{ stopColor: 'var(--bronze)' }} />
                  <stop offset=".25" style={{ stopColor: 'var(--gold)' }} />
                  <stop offset=".5" style={{ stopColor: 'var(--bronze)' }} />
                  <stop offset=".75" style={{ stopColor: 'var(--gold)' }} />
                  <stop offset="1" style={{ stopColor: 'var(--bronze)' }} />
                </linearGradient>
              </defs>
              <path fill="url(#v05-gw)" fillOpacity=".5" d="M0 52 Q180 10 360 52 T720 52 T1080 52 T1440 52 T1800 52 T2160 52 T2520 52 T2880 52 V120 H0 Z" />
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
      </div>

      <main>
        <div className="v-02">
          <section className="stats" aria-labelledby="v05-stats-title">
            <div className="wrap">
              <div className="stats-panel reveal">
                <div className="stats-head">
                  <h2 id="v05-stats-title">Young people, <em>speaking up</em>.</h2>
                  <p>{uReport.about}</p>
                </div>
                <div
                  className="tiles"
                  onPointerMove={(e) => {
                    const tile = (e.target as HTMLElement).closest<HTMLElement>('.tile-in');
                    if (!tile || e.pointerType !== 'mouse') return;
                    const r = tile.getBoundingClientRect();
                    tile.style.setProperty('--mx', `${e.clientX - r.left}px`);
                    tile.style.setProperty('--my', `${e.clientY - r.top}px`);
                  }}
                >
                  <div className="tile reveal d1">
                    <div className="tile-in">
                      <div className="tile-meta">{heroStat.label}</div>
                      <div>
                        <StatNum count={heroStat.count} suffix={heroStat.suffix} />
                        <p className="tile-label">{uReport.sms}.</p>
                      </div>
                      <i className="tile-bar" aria-hidden="true" />
                    </div>
                  </div>
                  {restStats.map((s, i) => (
                    <div key={s.label} className={`tile reveal d${i + 2}${i === restStats.length - 1 ? ' tile-wide' : ''}`}>
                      <div className="tile-in">
                        <div className="tile-meta">{s.label}</div>
                        <div>
                          <StatNum count={s.count} suffix={s.suffix} />
                        </div>
                        <i className="tile-bar" aria-hidden="true" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="v-01">
          <section className="causes" id="roles" aria-labelledby="v05-roles-title">
            <div className="wrap">
              <div className="causes-head">
                <h2 className="h2" id="v05-roles-title">Five roles, <em>one</em> registration.</h2>
                <p>Point at a role to see what it involves.</p>
              </div>
              <RoleStrips registrationOpen={registrationOpen} held={held} onApply={goToRegister} onStatus={goToStatus} />
            </div>
          </section>
        </div>

        <div className="v-02">
          <section className="band" id="how" aria-labelledby="v05-how-title">
            <div className="wrap">
              <h2 className="h2 reveal" id="v05-how-title">From your phone to the <em>event floor</em>, in four steps.</h2>
              <div className="journey">
                <ol className="steps">
                  {STEPS.map((s, i) => (
                    <li key={s.h} className={`step${stacked || step === i + 1 ? ' active' : ''}`} data-step={i + 1}>
                      <h3>{s.h}</h3>
                      <p>{s.p}</p>
                    </li>
                  ))}
                </ol>

                <div className="phone-col" data-step={step} ref={phoneCol}>
                  <div
                    className="phone"
                    data-step={step}
                    role="img"
                    aria-label="Phone showing the volunteer registration flow: details form, one device confirmation, registration ID under review, then approved with a cohort and shift"
                  >
                    <div className="screen">
                      <div className="scr scr-1">
                        <div className="scr-top"><span>9:41</span><span>Register</span></div>
                        <h4>Your details</h4>
                        <div>
                          <div className="mini-label">Full name</div>
                          <div className="field"><b>Hanna Tesfaye</b></div>
                        </div>
                        <div>
                          <div className="mini-label">Phone number</div>
                          <div className="field"><span className="muted">+251</span><b>91 234 5678</b></div>
                        </div>
                        <div>
                          <div className="mini-label">FAN (16 digits)</div>
                          <div className="field"><b>6140 2287 5512 9034</b><span className="caret" /></div>
                        </div>
                        <div className="photo-row">
                          <span className="avatar">H</span>
                          <span><strong>Passport-style photo</strong><small>Added</small></span>
                          <i className="tick"><Check strokeWidth={1.75} /></i>
                        </div>
                        <div className="p-btn">Continue</div>
                      </div>

                      <div className="scr scr-2">
                        <div className="scr-top"><span>9:43</span><span>Confirm</span></div>
                        <div className="device-glyph"><Smartphone aria-hidden strokeWidth={1.75} /></div>
                        <h4>One device, one person</h4>
                        <p className="scr-note">This phone can hold only this registration, so check it is yours.</p>
                        <div className="confirm">
                          <span><i className="tick"><Check strokeWidth={1.75} /></i>I am registering myself</span>
                          <span><i className="tick"><Check strokeWidth={1.75} /></i>This is my only registration</span>
                        </div>
                        <div className="p-btn">Submit registration</div>
                      </div>

                      <div className="scr scr-3">
                        <div className="scr-top"><span>9:44</span><span>Submitted</span></div>
                        <h4>Registration received</h4>
                        <div className="id-card">
                          <small>Registration ID</small>
                          <strong>048213</strong>
                          <span>Hanna Tesfaye</span>
                        </div>
                        <div className="status-row">
                          <span>Status</span>
                          <b className="pending"><i />Under review</b>
                        </div>
                        <p className="scr-note">Check again any time with this ID and your phone number.</p>
                        <div className="p-btn p-btn-line">Save my ID</div>
                      </div>

                      <div className="scr scr-4">
                        <div className="scr-top"><span>9:46</span><span>Status</span></div>
                        <div className="status-row">
                          <span>ID 048213</span>
                          <b className="state">
                            <i><Check strokeWidth={1.75} /></i>
                            <span className="state-label">
                              <span className="was">Under review</span>
                              <span className="now">Approved</span>
                            </span>
                          </b>
                        </div>
                        <h4>You are in, Hanna.</h4>
                        <div className="sched">
                          <div className="sched-head">Your cohort</div>
                          <div className="sched-row"><span className="sched-k">Shift</span><span>Day 1, 08:00</span></div>
                          <div className="sched-row"><span className="sched-k">Team</span><span>Registration</span></div>
                        </div>
                        <div className="field"><span className="muted">Venue</span><b>Confirmed by SMS</b></div>
                        <p className="scr-note">Check in on the day with your registration ID, and your hours are logged.</p>
                      </div>
                    </div>
                  </div>
                  <div className="dots">
                    {STEPS.map((s, i) => (
                      <button
                        key={s.h}
                        type="button"
                        aria-label={`Show screen ${i + 1}: ${s.h}`}
                        aria-pressed={step === i + 1}
                        onClick={() => pickScreen(i + 1)}
                      >
                        <i />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="band why" id="why" aria-labelledby="v05-why-title">
            <div className="wrap">
              <div className="why-head">
                <h2 className="h2 reveal" id="v05-why-title">Work you will <em>talk about</em> for years.</h2>
                <p className="lede reveal d2">
                  Volunteers keep summits, conferences and community days running in Addis Ababa. Here is what you get back.
                </p>
              </div>
              <div className="why-grid">
                {reasons.map(({ icon: Icon, title, text }, i) => (
                  <article key={title} className={`reason r-${i + 1} shell reveal d${(i % 3) + 1}`}>
                    <div className="core">
                      <Icon className="glyph" aria-hidden strokeWidth={1.75} />
                      <div>
                        <h3>{title}</h3>
                        <p>{text}</p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        </div>

        <div className="cur">
          <VolunteerWeb />
        </div>

        <div className="v-04">
          <section className="work" id="work" aria-labelledby="v05-work-title">
            <div className="wrap work-head rv">
              <h2 className="h2" id="v05-work-title">Where U-Reporters have volunteered <em>recently</em>.</h2>
            </div>
            <ul className="work-list">
              {recentWork.map((w) => (
                <li className="job" key={w.short}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={w.image} alt={w.imageAlt} width={1600} height={900} loading="lazy" decoding="async" />
                  <div className="wrap job-in rv">
                    <h3>
                      <span className="job-short">{w.short}</span>
                      <span className="job-name">{w.name}</span>
                    </h3>
                    <p className="job-meta mono">
                      {w.when} · {w.where}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="final" id="join" aria-labelledby="v05-final-title">
            <div className="wrap">
              <h2 className={'h2 rv' + pending} id="v05-final-title">
                {registrationOpen ? (
                  <>Ready to represent <em>Ethiopia</em> and the continent?</>
                ) : (
                  <>Registration is <em>closed</em>.</>
                )}
              </h2>
              <p className={'lede rv' + pending} {...slot}>
                {registrationOpen
                  ? 'Register once, on this device, to join a volunteer cohort. Already applied? Check your status any time.'
                  : 'We are no longer accepting new volunteer applications. Already applied? Check your status with your registration ID and phone number.'}
              </p>
              <div className="rv">{ctas}</div>
            </div>
          </section>

          <footer className="foot">
            <div className="wrap">
              <div className="foot-grid">
                <div>
                  <span className="foot-plate">
                    <LandingLogo variant="full" />
                  </span>
                  <p className="foot-theme">{platform.tagline}</p>
                  <p className="foot-sub">
                    Telegram <span className="mono">{uReport.telegram}</span>
                  </p>
                </div>
                <div>
                  <h4>Volunteers</h4>
                  <ul>
                    <li><a href="#roles">Roles</a></li>
                    <li><a href="#how">How it works</a></li>
                    <li><a href="#why">Why volunteer</a></li>
                    <li><a href="#work">Recent work</a></li>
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
      </main>
    </div>
  );
}
