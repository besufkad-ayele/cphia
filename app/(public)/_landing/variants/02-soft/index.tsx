'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowRight, ArrowUpRight, Check, Smartphone } from 'lucide-react';
import { LandingLogo } from '../../LandingLogo';
import { useLandingActions } from '../../content';
import { eligibility, highlights, platform, reasons, recentWork, roles, stats, uReport } from '../../copy';

import './styles.css';

const STEPS = [
  {
    h: 'Register on this device',
    p: 'Fill in your name, phone number and 16-digit FAN, then add a passport-style photo for your volunteer ID.',
  },
  {
    h: 'One device, one person',
    p: 'Each phone holds one volunteer registration. Confirm the details are yours before you submit.',
  },
  {
    h: 'Keep your registration ID',
    p: 'You get a registration ID. Use it with your phone number to check your status, which reads under review at first.',
  },
  {
    h: 'Join a cohort, then check in',
    p: 'Once approved, you are placed in a cohort with a team and shifts. Check in on the day and your hours are logged.',
  },
];

const LEAD = 'Volunteer for';
const ROTOR = [platform.tagline.replace(`${LEAD} `, ''), 'Addis Ababa', 'the next summit', 'your community', 'Africa'];
const SWAP_MS = 2800;
const CYCLE_MS = 3400;

const still = () =>
  document.documentElement.dataset.motion === 'off' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** "30,000+" -> ["30,000", "+"] */
const splitStat = (value: string): [string, string] => {
  const number = value.replace(/[^\d,]/g, '');
  return [number, value.slice(number.length)];
};

/** Final value from the server; the digits only settle into place once in view. */
function StatNum({ value }: { value: string }) {
  const [n, suffix] = splitStat(value);
  return (
    <div className="num">
      <span>{n}</span>
      {suffix}
    </div>
  );
}

export default function Variant() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  const root = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const phoneCol = useRef<HTMLDivElement>(null);
  const burger = useRef<HTMLButtonElement>(null);
  const picked = useRef(false);
  const syncCycle = useRef(() => {});
  const [menuOpen, setMenuOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [solid, setSolid] = useState(false);
  const [step, setStep] = useState(1);
  const [stacked, setStacked] = useState(false);
  /* CTA slots hold their space, invisibly, until we know whether registration is open */
  const hold = registrationKnown ? undefined : true;

  /* nav goes solid once past the hero */
  useEffect(() => {
    const io = new IntersectionObserver((e) => setSolid(!e[0].isIntersecting), {
      rootMargin: '-80px 0px 0px 0px',
    });
    io.observe(hero.current!);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !root.current?.classList.contains('menu-open')) return;
      setMenuOpen(false);
      burger.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (menuOpen) root.current?.querySelector<HTMLElement>('.menu a')?.focus();
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  /* rotor (one full cycle, resting on the first word), reveals */
  useEffect(() => {
    const el = root.current!;
    const timers = new Set<number>();
    setReady(true);

    const words = Array.from(el.querySelectorAll<HTMLElement>('.rotor span'));
    let wi = 0;
    const swap = () => {
      if (still()) return;
      if (document.hidden) {
        timers.add(window.setTimeout(swap, SWAP_MS));
        return;
      }
      const cur = words[wi];
      cur.classList.remove('on');
      cur.classList.add('off');
      timers.add(window.setTimeout(() => cur.classList.remove('off'), 900));
      wi = (wi + 1) % words.length;
      words[wi].classList.add('on');
      if (wi !== 0) timers.add(window.setTimeout(swap, SWAP_MS));
    };
    timers.add(window.setTimeout(swap, SWAP_MS));

    const revealIO = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('in');
            revealIO.unobserve(en.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    el.querySelectorAll('.reveal').forEach((r) => {
      if (still()) r.classList.add('in');
      else revealIO.observe(r);
    });


    return () => {
      revealIO.disconnect();
      timers.forEach((t) => clearTimeout(t));
    };
  }, []);

  /* journey: the step in the middle of the screen drives the phone;
     stacked layouts show every step and cycle the phone while it is on screen,
     until someone picks a screen with the dots */
  useEffect(() => {
    const el = root.current!;
    const mq = window.matchMedia('(max-width:960px)');
    let visible = false;
    let cycle: number | undefined;
    const sync = () => {
      const run = mq.matches && visible && !picked.current && !still();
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
    el.querySelectorAll('.step').forEach((s) => stepIO.observe(s));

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

  const closeOnLink = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('a, button')) setMenuOpen(false);
  };

  const [heroStat, ...restStats] = stats;

  return (
    <div ref={root} className={`v-02${ready ? ' is-ready' : ''}${menuOpen ? ' menu-open' : ''}`}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;1,9..144,300;1,9..144,400&family=Plus+Jakarta+Sans:wght@400;500;600&display=swap"
        precedence="default"
      />

      <nav className={`nav${solid ? ' is-solid' : ''}`} aria-label="Main">
        <a className="brand" href="#top" aria-label={`${platform.name}, back to top`}>
          <LandingLogo variant="mark" className="brand-mark" />
          <span>{platform.name}</span>
        </a>
        <ul className="nav-links">
          <li><a href="#how">How it works</a></li>
          <li><a href="#why">Why volunteer</a></li>
          <li><a href="#roles">Roles</a></li>
          <li><a href="#apply">Who can apply</a></li>
        </ul>
        {registrationOpen ? (
          <button type="button" className="btn btn-gold nav-cta" onClick={goToRegister} aria-hidden={hold} data-hold={hold}>Register</button>
        ) : (
          <button type="button" className="btn btn-gold nav-cta" onClick={goToStatus}>Check status</button>
        )}
        <button
          ref={burger}
          type="button"
          className="burger"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="v02-menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span></span><span></span>
        </button>
      </nav>

      <div className="menu-scrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />
      <div className="menu" id="v02-menu" aria-hidden={!menuOpen} inert={!menuOpen} onClick={closeOnLink}>
        <ul>
          <li><a href="#work">Recent work</a></li>
          <li><a href="#how">How it works</a></li>
          <li><a href="#why">Why volunteer</a></li>
          <li><a href="#roles">Roles</a></li>
          <li><a href="#apply">Who can apply</a></li>
        </ul>
        <div className="menu-ctas">
          {registrationOpen ? (
            <button type="button" className="btn btn-forest" onClick={goToRegister} aria-hidden={hold} data-hold={hold}>
              Apply to volunteer <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
            </button>
          ) : null}
          <button type="button" className="text-link" onClick={goToStatus}>Check my status</button>
        </div>
      </div>

      <main id="top" inert={menuOpen}>
        {/* HERO */}
        <section className="hero" ref={hero}>
          <div className="hero-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={platform.heroImage} alt={platform.heroAlt} fetchPriority="high" />
          </div>
          <div className="wrap hero-inner">
            <h1>
              <span className="lead">{LEAD}</span>
              <span className="sr-only">{ROTOR[0]}</span>
              <span className="rotor" aria-hidden="true">
                {ROTOR.map((word, i) => (
                  <span key={word} className={i === 0 ? 'on' : undefined}>{word}</span>
                ))}
              </span>
            </h1>
            <p className="hero-sub">
              {platform.intro}{' '}
              <span aria-hidden={hold} data-hold={hold}>
                {registrationOpen
                  ? 'Registration is open.'
                  : 'Volunteer registration for this intake is now closed.'}
              </span>
            </p>
            <div className="hero-ctas" aria-hidden={hold} data-hold={hold}>
              {registrationOpen ? (
                <>
                  <button type="button" className="btn btn-gold" onClick={goToRegister}>
                    Apply to volunteer <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={goToStatus}>
                    Check my status <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-gold" onClick={goToStatus}>
                  Check application status <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                </button>
              )}
            </div>
            <div className="hero-foot">
              <ul className="facts">
                {highlights.map(({ icon: Icon, label }) => (
                  <li key={label}><Icon aria-hidden strokeWidth={1.75} />{label}</li>
                ))}
              </ul>
              <span className="scroll-cue">Scroll <i></i></span>
            </div>
          </div>
        </section>

        {/* STATS + ABOUT */}
        <section className="stats" aria-labelledby="v02-stats-title">
          <div className="wrap">
            <div className="stats-panel reveal">
              <div className="stats-head">
                <h2 id="v02-stats-title">Young people, <em>speaking up</em>.</h2>
                <p>{uReport.about}</p>
              </div>
              <div className="tiles">
                <div className="tile reveal d1">
                  <div className="tile-in">
                    <div className="tile-meta">{heroStat[0]}</div>
                    <div>
                      <StatNum value={heroStat[1]} />
                      <p className="tile-label">{uReport.sms}.</p>
                    </div>
                  </div>
                </div>
                {restStats.map(([label, value], i) => {
                  const wide = i === restStats.length - 1;
                  return (
                    <div key={label} className={`tile reveal d${i + 2}${wide ? ' tile-wide' : ''}`}>
                      <div className="tile-in">
                        <div className="tile-meta">{label}</div>
                        <div>
                          <StatNum value={value} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="stats-foot">U-Report on Telegram: {uReport.telegram}</p>
            </div>
          </div>
        </section>

        {/* RECENT WORK */}
        <section className="band work" id="work" aria-labelledby="v02-work-title">
          <div className="wrap">
            <span className="kicker reveal">Recent work</span>
            <h2 className="h2 reveal d1" id="v02-work-title">Where U-Reporters have volunteered <em>recently</em>.</h2>
            <ul className="work-grid" data-count={Math.min(recentWork.length, 3)}>
              {recentWork.map((w, i) => (
                <li key={w.short} className={`work-card reveal d${(i % 3) + 1}`}>
                  <div className="work-photo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.image} alt={w.imageAlt} loading="lazy" />
                  </div>
                  <div className="work-cap">
                    <span className="work-short">{w.short}</span>
                    <h3>{w.name}</h3>
                    <p className="work-meta">{w.when}, {w.where}</p>
                    <p className="work-fact">{w.fact}.</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section className="band" id="how" aria-labelledby="v02-how-title">
          <div className="wrap">
            <span className="kicker reveal">How it works</span>
            <h2 className="h2 reveal d1" id="v02-how-title">From your phone to the <em>event floor</em>, in four steps.</h2>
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
                    {/* 1: details */}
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

                    {/* 2: one device */}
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

                    {/* 3: registration ID */}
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

                    {/* 4: approved */}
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

        {/* WHY VOLUNTEER */}
        <section className="band why" id="why" aria-labelledby="v02-why-title">
          <div className="wrap">
            <div className="why-head">
              <div>
                <span className="kicker reveal">Why volunteer</span>
                <h2 className="h2 reveal d1" id="v02-why-title">Work you will <em>talk about</em> for years.</h2>
              </div>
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

        {/* ROLES */}
        <section className="band roles" id="roles" aria-labelledby="v02-roles-title">
          <div className="wrap roles-layout">
            <div>
              <span className="kicker reveal">Volunteer roles</span>
              <h2 className="h2 reveal d1" id="v02-roles-title">Five teams, <em>one</em> cohort.</h2>
              <p className="lede reveal d2">
                Volunteers work in five areas, from accreditation at the door to wayfinding across the venue.
              </p>
              {registrationOpen ? (
                <div className="reveal d3" aria-hidden={hold} data-hold={hold}>
                  <button type="button" className="btn btn-gold" onClick={goToRegister}>
                    Apply to volunteer <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
                  </button>
                </div>
              ) : null}
            </div>

            <ol className="role-list">
              {roles.map(({ icon: Icon, label }, i) => (
                <li key={label} className={`role reveal d${(i % 4) + 1}`}>
                  <span className="role-n">0{i + 1}</span>
                  <Icon className="role-icon" aria-hidden strokeWidth={1.75} />
                  <span className="role-label">{label}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ELIGIBILITY */}
        <section className="band" id="apply" aria-labelledby="v02-apply-title">
          <div className="wrap apply-layout">
            <div>
              <span className="kicker reveal">Who can apply</span>
              <h2 className="h2 reveal d1" id="v02-apply-title">Four things to <em>check</em> before you start.</h2>
              <p className="lede reveal d2">
                If all four are true for you, you can register. Already applied? You can look up your status with your registration ID and phone number.
              </p>
              <button type="button" className="text-link reveal d3" onClick={goToStatus}>Check my status</button>
            </div>

            <div className="shell reveal d2">
              <ul className="core checklist">
                {eligibility.map((item) => (
                  <li key={item}>
                    <i className="tick"><Check strokeWidth={1.75} /></i>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="final" aria-labelledby="v02-join-title">
          <div className="wrap">
            <div className="final-card reveal">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/urban-corridor.jpg" alt="" loading="lazy" />
              <div className="final-in" aria-hidden={hold} data-hold={hold}>
                {registrationOpen ? (
                  <>
                    <h2 id="v02-join-title">Ready to represent Ethiopia <em>and the continent</em>?</h2>
                    <p>One registration per person, made on your own phone. Already applied? Check your status any time.</p>
                    <div className="hero-ctas">
                      <button type="button" className="btn btn-gold" onClick={goToRegister}>
                        Apply to volunteer <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={goToStatus}>
                        Check my status <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 id="v02-join-title">Registration is <em>closed</em>.</h2>
                    <p>We are no longer accepting new volunteer applications. Already applied? Check your status with your registration ID and phone number.</p>
                    <div className="hero-ctas">
                      <button type="button" className="btn btn-gold" onClick={goToStatus}>
                        Check application status <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer inert={menuOpen}>
        <div className="wrap">
          <div className="foot-top">
            <div className="foot-brand">
              <div className="logo-plate">
                <LandingLogo variant="full" className="foot-logo" />
              </div>
              <p>{platform.name}. Volunteer cohorts for summits, conferences and community events in Addis Ababa.</p>
            </div>
            <div className="foot-col">
              <h3>Volunteers</h3>
              <ul>
                <li><a href="#work">Recent work</a></li>
                <li><a href="#how">How it works</a></li>
                <li><a href="#why">Why volunteer</a></li>
                <li><a href="#roles">Roles</a></li>
                <li><a href="#apply">Who can apply</a></li>
              </ul>
            </div>
            <div className="foot-col">
              <h3>Your application</h3>
              <ul>
                {registrationOpen ? (
                  <li aria-hidden={hold} data-hold={hold}><button type="button" onClick={goToRegister}>Register</button></li>
                ) : null}
                <li><button type="button" onClick={goToStatus}>Check status</button></li>
              </ul>
            </div>
          </div>
          <div className="foot-base">
            <span>U-Report is run by UNICEF with the Ministry of Women and Social Affairs.</span>
            <span>Telegram: {uReport.telegram}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
