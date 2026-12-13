'use client';

import { useEffect, useRef, useState } from 'react';
import { useLandingActions } from '../../content';
import { eligibility, platform, reasons, recentWork, roles, stats, uReport } from '../../copy';
import { LandingLogo } from '../../LandingLogo';

import './styles.css';

const WORDS = ['Ethiopia', 'Addis Ababa', 'the next summit', 'your community', 'Africa'] as const;

const ROLE_NOTES: Record<(typeof roles)[number]['label'], string> = {
  'Registration & accreditation':
    'Help guests collect their badges and get through the registration desks quickly when they arrive.',
  'Session & hall management':
    'Keep sessions running on time: seating people, guiding speakers to the stage and passing microphones during questions.',
  'Protocol & guest liaison':
    'Welcome speakers and invited guests, and walk them to where they need to be next.',
  'Media & digital communications':
    'Support the press area and the event’s online channels, from session photos to posts while the room is still full.',
  'Logistics & wayfinding':
    'Point people to the right hall, move materials where they are needed, and keep entrances and corridors flowing.',
};

const STEPS = [
  { title: 'Register once', text: 'Fill in the form on this device. One registration, one device, one person.' },
  { title: 'Keep your ID', text: 'You get a registration ID at the end. Use it with your phone number to check your status any time.' },
  { title: 'Get placed', text: 'Selected volunteers are placed in a cohort, then a team and their shifts.' },
  { title: 'Check in', text: 'On the day you check in, and your hours are logged against your registration.' },
];

const STAT_CELLS = ['lead', 'c2', 'c3', 'c4'] as const;

function motionOff() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function StatNumber({ value }: { value: string }) {
  const plus = value.endsWith('+');
  return (
    <span className="num">
      {plus ? value.slice(0, -1) : value}
      {plus ? <small>+</small> : null}
    </span>
  );
}

export default function Variant() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  const root = useRef<HTMLDivElement>(null);
  const [word, setWord] = useState(0);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const els = el.querySelectorAll<HTMLElement>('.rv');
    if (motionOff() || !('IntersectionObserver' in window)) {
      els.forEach((e) => e.classList.add('in'));
      return;
    }
    els.forEach((e) => {
      if (e.getBoundingClientRect().top < window.innerHeight) e.classList.add('in');
    });
    el.classList.add('js');
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    els.forEach((e) => {
      if (!e.classList.contains('in')) io.observe(e);
    });
    return () => io.disconnect();
  }, []);

  // One pass through the words, ending back on the first. Paused while the tab is hidden.
  useEffect(() => {
    if (motionOff()) return;
    let step = 0;
    let timer: number | undefined;
    const advance = () => {
      timer = undefined;
      if (document.hidden) return;
      step += 1;
      setWord(step % WORDS.length);
      if (step < WORDS.length) timer = window.setTimeout(advance, 2800);
    };
    const onVisible = () => {
      if (!document.hidden && timer === undefined && step < WORDS.length) {
        timer = window.setTimeout(advance, 2800);
      }
    };
    timer = window.setTimeout(advance, 2800);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Until the registration check answers, CTA slots keep their space but stay invisible.
  const wait = !registrationKnown;
  const pending = { className: wait ? 'pending' : undefined, 'aria-hidden': wait || undefined };

  const ctas = registrationOpen ? (
    <div className={wait ? 'ctas pending' : 'ctas'} aria-hidden={pending['aria-hidden']}>
      <button type="button" className="btn btn-solid" onClick={goToRegister}>
        Apply to volunteer
      </button>
      <button type="button" className="btn btn-line" onClick={goToStatus}>
        Check your status
      </button>
    </div>
  ) : (
    <div className="ctas">
      <p className="closed">Volunteer registration for this intake is closed.</p>
      <button type="button" className="btn btn-solid" onClick={goToStatus}>
        Check application status
      </button>
    </div>
  );

  return (
    <div className="v-03" ref={root}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400&family=Geist:wght@400;500&display=swap"
        precedence="default"
      />
      <a className="skip" href="#v03-main">
        Skip to content
      </a>

      <header className="mast">
        <div className="wrap">
          <a href="/" className="brand">
            <LandingLogo className="logo" />
            <span>{platform.name}</span>
          </a>
          <nav aria-label="Main">
            <a href="#v03-roles" className="nav-roles">
              Roles
            </a>
            <a href="#v03-apply" className="nav-apply">
              Who can apply
            </a>
            <button type="button" className="link" onClick={goToStatus}>
              Status
            </button>
            {registrationOpen ? (
              <button
                type="button"
                className={wait ? 'btn btn-solid pending' : 'btn btn-solid'}
                aria-hidden={pending['aria-hidden']}
                onClick={goToRegister}
              >
                Register
              </button>
            ) : null}
          </nav>
        </div>
      </header>

      <main id="v03-main">
        <section className="cover">
          <div className="wrap">
            <div className="issue">
              <em>A volunteer brief, U-Report Ethiopia</em>
              <span>Addis Ababa</span>
            </div>
            <h1>
              <span className="sr">{platform.tagline}</span>
              <span aria-hidden="true">
                Volunteer for{' '}
                <span className="rot">
                  {WORDS.map((w, i) => (
                    <span key={w} className={i === word ? 'on' : undefined}>
                      {w}
                    </span>
                  ))}
                </span>
              </span>
            </h1>
            <div className="cover-grid">
              <div>
                <p className="lede">{platform.intro}</p>
                {ctas}
              </div>
              <figure className="plate">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={platform.heroImage}
                  alt={platform.heroAlt}
                  width={1600}
                  height={1067}
                  decoding="async"
                  fetchPriority="high"
                />
                <figcaption>Addis Ababa, where the cohorts serve.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="band sunk" aria-labelledby="v03-stats-h">
          <div className="wrap">
            <div className="head rv">
              <span className="no">i.</span>
              <h2 id="v03-stats-h">U-Report, in numbers</h2>
              <p>The platform behind the volunteer roll, and the size of the rooms it has worked in.</p>
            </div>
            <div className="bento impact">
              {stats.map(([label, value], i) => (
                <div key={label} className={`cell ${STAT_CELLS[i]} rv`}>
                  {i === 0 ? <span className="rule" aria-hidden="true" /> : null}
                  <StatNumber value={value} />
                  <p className="cap">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="band" id="v03-work" aria-labelledby="v03-work-h">
          <div className="wrap">
            <div className="head rv">
              <span className="no">ii.</span>
              <h2 id="v03-work-h">Recent work</h2>
              <p>Where U-Reporters have volunteered recently.</p>
            </div>
            <ol className="events">
              {recentWork.map((w, i) => (
                <li key={w.short} className="rv">
                  <span className="i">{String(i + 1).padStart(2, '0')}</span>
                  <div className="ev">
                    <h3>
                      {w.short}
                      <em>{w.name}</em>
                    </h3>
                    <p className="meta">
                      {w.when}, {w.where}
                    </p>
                    <p className="fact">{w.fact}.</p>
                  </div>
                  <figure className="plate">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.image} alt={w.imageAlt} width={480} height={320} loading="lazy" decoding="async" />
                  </figure>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="band sunk" aria-labelledby="v03-about-h">
          <div className="wrap about">
            <div className="side rv">
              <div className="head single">
                <span className="no">iii.</span>
                <h2 id="v03-about-h">About U-Report</h2>
              </div>
              <p className="theme">{uReport.about}</p>
              <dl className="facts">
                <div>
                  <dt>U-Reporters</dt>
                  <dd>{uReport.reporters} in Ethiopia</dd>
                </div>
                <div>
                  <dt>SMS</dt>
                  <dd>{uReport.sms}</dd>
                </div>
                <div>
                  <dt>Telegram</dt>
                  <dd>{uReport.telegram}</dd>
                </div>
              </dl>
            </div>
            <dl className="reasons rv">
              {reasons.map((r) => (
                <div key={r.title}>
                  <dt>{r.title}</dt>
                  <dd>{r.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="band" id="v03-roles" aria-labelledby="v03-roles-h">
          <div className="wrap">
            <div className="head rv">
              <span className="no">iv.</span>
              <h2 id="v03-roles-h">An index of the roles</h2>
              <p>Five teams keep an event moving. Open one to see what the work looks like.</p>
            </div>
            <div className="index rv">
              {roles.map((r, i) => {
                const Icon = r.icon;
                return (
                  <details key={r.label}>
                    <summary>
                      <span className="i">{String(i + 1).padStart(2, '0')}</span>
                      <span className="name">{r.label}</span>
                      <Icon className="ico" size={20} strokeWidth={1.75} aria-hidden="true" />
                      <span className="tog" aria-hidden="true" />
                    </summary>
                    <p className="note">{ROLE_NOTES[r.label]}</p>
                  </details>
                );
              })}
            </div>
          </div>
        </section>

        <section className="band sunk" aria-labelledby="v03-how-h">
          <div className="wrap">
            <div className="head rv">
              <span className="no">v.</span>
              <h2 id="v03-how-h">From registration to the hall</h2>
              <p>All of it works on a phone. Register once, on the device you will keep using.</p>
            </div>
            <ol className="steps rv">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <span className="n">{i + 1}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="band" id="v03-apply" aria-labelledby="v03-apply-h">
          <div className="wrap">
            <div className="head rv">
              <span className="no">vi.</span>
              <h2 id="v03-apply-h">Who can apply</h2>
              <p>Four conditions. If all of them hold for you, the form takes a few minutes.</p>
            </div>
            <ol className="terms rv">
              {eligibility.map((item, i) => (
                <li key={item}>
                  <span className="n">{i + 1}.</span>
                  <p>{item}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="band close" aria-labelledby="v03-join-h">
          <div className="wrap rv">
            <h2 id="v03-join-h" {...pending}>
              {registrationOpen ? (
                <>
                  Addis needs a steady pair of hands. <em>Apply today.</em>
                </>
              ) : (
                <>
                  Registration is closed. <em>Your status is one tap away.</em>
                </>
              )}
            </h2>
            <p {...pending}>
              {registrationOpen
                ? 'Already applied? Check your status anytime with your registration ID.'
                : 'We are no longer accepting new volunteer applications. Already applied? Check your status with your registration ID and phone number.'}
            </p>
            {ctas}
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="wrap">
          <LandingLogo className="logo" />
          <div>
            <p>{platform.name}</p>
            <p className="fine">Part of U-Report Ethiopia.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
