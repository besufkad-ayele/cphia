'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, Globe, Leaf, Menu, Presentation, Users, X, type LucideIcon } from 'lucide-react';
import { useLandingActions } from '../../content';
import { eligibility, highlights, platform, reasons, recentWork, roles, stats, uReport } from '../../copy';
import { LandingLogo } from '../../LandingLogo';

import './styles.css';

const WORDS = ['Ethiopia', 'Addis Ababa', 'the next summit', 'your community', 'Africa'];

const TAGS = roles.map((role) => {
  const [lead, rest] = role.label.split(' & ');
  return (
    <>
      {lead} & <b>{rest}</b>
    </>
  );
});

const SECTIONS = [
  ['#about', 'About'],
  ['#work', 'Recent work'],
  ['#roles', 'Roles'],
  ['#how', 'How it works'],
] as const;

const STAT_STORY: { icon: LucideIcon; cap: string; tone: string }[] = [
  { icon: Users, cap: 'young people in Ethiopia speaking up through U-Report', tone: 'var(--forest)' },
  { icon: Globe, cap: 'countries where young people use U-Report', tone: 'var(--green)' },
  { icon: Leaf, cap: 'people at the Second Africa Climate Summit in Addis Ababa, September 2025', tone: 'var(--bronze)' },
  { icon: Presentation, cap: 'participants at the International Conference on Public Health in Africa. You could be at the next one.', tone: 'var(--forest-950)' },
];

const ROLE_COPY = [
  'Be the first face guests meet. Help them get registered and accredited so they can get inside.',
  'Keep sessions and panels running on time, from the hall doors to the speaker seats.',
  'Work alongside the protocol team to receive and guide VIPs and official delegations.',
  'Support the media and digital team as the event is reported to the country and beyond.',
  'Help guests find their way around the venue, from the gate to the right hall.',
];

const ROLE_TONES = ['var(--forest)', 'var(--green)', 'var(--bronze)', 'var(--forest-950)', 'var(--crimson)'];

const STEPS: [string, string][] = [
  ['Register on this device', 'One registration, one device, one person. Fill it in on the phone you will keep using.'],
  ['Get your registration ID', 'You get it when your registration goes through. Use it with your phone number to check your status any time.'],
  ['Join a cohort and a team', 'You are placed in a cohort for an event, with a team and your shifts.'],
  ['Check in on the day', 'Check in when you arrive for each shift. Your hours are logged against your registration.'],
];

const still = () =>
  document.documentElement.dataset.motion === 'off' ||
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Whole-word rotor: every item sits in one grid cell so the widest one sets
 *  the size. Plays one cycle, rests on the first item, never swaps when still. */
function Rotor({ items, ms, className }: { items: ReactNode[]; ms: number; className: string }) {
  const [index, setIndex] = useState(0);
  const count = items.length;

  useEffect(() => {
    if (still()) return;
    let step = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      if (still()) {
        clearInterval(id);
        setIndex(0);
        return;
      }
      step += 1;
      setIndex(step % count);
      if (step === count) clearInterval(id);
    }, ms);
    return () => clearInterval(id);
  }, [count, ms]);

  const prev = (index - 1 + count) % count;
  return (
    <span className={`rotor ${className}`} aria-hidden="true">
      {items.map((item, i) => (
        <span key={i} className={i === index ? 'rotor-item on' : i === prev ? 'rotor-item was' : 'rotor-item'}>
          {item}
        </span>
      ))}
    </span>
  );
}

function Wave() {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const wave = ref.current!;
    const sync = () => (still() ? wave.pauseAnimations() : wave.unpauseAnimations());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    return () => observer.disconnect();
  }, []);

  return (
    <svg ref={ref} className="wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="v01-gw" x1="0" x2="1" y1="0" y2="0">
          <stop className="s-edge" offset="0" />
          <stop className="s-mid" offset=".5" />
          <stop className="s-edge" offset="1" />
        </linearGradient>
      </defs>
      <path fill="url(#v01-gw)" opacity=".5" d="M0,56 C240,96 480,20 720,52 C960,84 1200,24 1440,60 L1440,120 L0,120 Z">
        <animate
          attributeName="d"
          dur="8s"
          repeatCount="indefinite"
          calcMode="spline"
          keyTimes="0;.5;1"
          keySplines=".45 0 .55 1;.45 0 .55 1"
          values="M0,56 C240,96 480,20 720,52 C960,84 1200,24 1440,60 L1440,120 L0,120 Z;
            M0,64 C240,24 480,92 720,60 C960,28 1200,90 1440,52 L1440,120 L0,120 Z;
            M0,56 C240,96 480,20 720,52 C960,84 1200,24 1440,60 L1440,120 L0,120 Z"
        />
      </path>
      <path className="w-line" fill="none" strokeWidth="1.5" d="M0,74 C260,104 500,44 740,72 C980,100 1220,50 1440,78">
        <animate attributeName="stroke-opacity" dur="3s" repeatCount="indefinite" values=".35;.9;.35" />
      </path>
      <path className="w-paper" d="M0,84 C260,112 500,60 740,86 C980,112 1220,66 1440,90 L1440,120 L0,120 Z">
        <animate
          attributeName="d"
          dur="8s"
          repeatCount="indefinite"
          calcMode="spline"
          keyTimes="0;.5;1"
          keySplines=".45 0 .55 1;.45 0 .55 1"
          values="M0,84 C260,112 500,60 740,86 C980,112 1220,66 1440,90 L1440,120 L0,120 Z;
            M0,90 C260,66 500,110 740,88 C980,66 1220,108 1440,84 L1440,120 L0,120 Z;
            M0,84 C260,112 500,60 740,86 C980,112 1220,66 1440,90 L1440,120 L0,120 Z"
        />
      </path>
    </svg>
  );
}

function StatStory() {
  const section = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    let active = -1;
    let scrollRaf = 0;
    let ticking = false;

    const setStat = (i: number) => {
      if (i === active) return;
      active = i;
      setCurrent(i);
    };

    const update = () => {
      const el = section.current;
      const pn = panel.current;
      if (!el || !pn) return;
      const r = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / total));
      if (r.top < window.innerHeight * 0.6 && active === -1) setStat(0);
      if (r.top <= 0) setStat(Math.min(stats.length - 1, Math.floor(p * stats.length)));
      pn.style.setProperty('--p', still() ? '1' : p.toFixed(3));
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      scrollRaf = requestAnimationFrame(() => {
        update();
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(scrollRaf);
    };
  }, []);

  return (
    <section className="deliver" id="numbers" ref={section} aria-labelledby="v01-deliver-title">
      <div className="deliver-stick">
        <div className="wrap deliver-grid">
          <div className="deliver-copy">
            <h2 id="v01-deliver-title">U-Report in numbers</h2>
            <div className="stat">
              {stats.map(([label, value], i) => (
                <div
                  key={label}
                  className={i === Math.max(0, current) ? 'stat-item on' : 'stat-item'}
                  aria-hidden={i === Math.max(0, current) ? undefined : true}
                >
                  <div className="stat-num">{value}</div>
                  <p className="stat-cap">{STAT_STORY[i].cap}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="stat-panel" ref={panel}>
            <div className="dashes" aria-hidden="true">
              {stats.map(([label], i) => (
                <i key={label} className={i <= Math.max(0, current) ? 'on' : undefined} />
              ))}
            </div>
            {stats.map(([label], i) => {
              const Icon = STAT_STORY[i].icon;
              return (
                <div
                  key={label}
                  className={i === Math.max(0, current) ? 'field on' : 'field'}
                  style={{ '--tone': STAT_STORY[i].tone } as CSSProperties}
                  aria-hidden="true"
                >
                  <Icon className="field-icon" strokeWidth={1.75} />
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function RoleStrips({
  registrationOpen,
  held,
  onApply,
  onStatus,
}: {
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
        const id = `v01-role-${i}`;
        return (
          <div
            key={role.label}
            className={i === open ? 'acc-item open' : 'acc-item'}
            style={{ '--c': ROLE_TONES[i] } as CSSProperties}
          >
            <button type="button" className="acc-strip" aria-expanded={i === open} aria-controls={id} onClick={() => setOpen(i)}>
              <span>{role.label}</span>
            </button>
            <div className="acc-body" id={id}>
              <Icon className="acc-icon" strokeWidth={1.75} aria-hidden="true" />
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

function MobileMenu({ onStatus }: { onStatus: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div className={open ? 'menu open' : 'menu'} ref={root}>
      <button
        type="button"
        className="menu-btn"
        ref={button}
        aria-expanded={open}
        aria-controls="v01-menu"
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen((o) => !o)}
      >
        <Menu className="menu-burger" size={20} strokeWidth={1.75} aria-hidden="true" />
        <X className="menu-x" size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <div className="sheet" id="v01-menu">
        <ul>
          {SECTIONS.map(([target, label]) => (
            <li key={target}>
              <a href={target} onClick={close}>
                {label}
              </a>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => {
                close();
                onStatus();
              }}
            >
              Check status
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}

export default function Variant() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  const [solid, setSolid] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const held = !registrationKnown;
  const slot = (className: string) => ({
    className: held ? `${className} pending` : className,
    'aria-hidden': held || undefined,
  });

  useEffect(() => {
    let raf = 0;
    const update = () => {
      setSolid(window.scrollY > 60);
      setShowTop(window.scrollY > window.innerHeight * 1.2);
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="v-01">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;700&display=swap"
        precedence="default"
      />

      <header className={solid ? 'header solid' : 'header'}>
        <div className="wrap header-in">
          <a className="brand" href="#top" aria-label={`${platform.name}, back to top`}>
            <span className="brand-mark">
              <LandingLogo variant="mark-white" />
            </span>
            <span className="brand-text">
              <span className="brand-name">{platform.name}</span>
              <Rotor className="tagline" items={TAGS} ms={3200} />
            </span>
          </a>
          <nav className="nav" aria-label="Main">
            {SECTIONS.map(([target, label]) => (
              <a key={target} className="link" href={target}>
                {label}
              </a>
            ))}
            <button type="button" {...slot(registrationOpen ? 'link status-link' : 'btn btn-gold')} onClick={goToStatus}>
              {registrationOpen ? 'Status' : 'Check status'}
            </button>
            {registrationOpen ? (
              <button type="button" {...slot('btn btn-gold')} onClick={goToRegister}>
                Register
              </button>
            ) : null}
          </nav>
          <MobileMenu onStatus={goToStatus} />
        </div>
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="v01-hero-title">
          <div className="hero-bg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={platform.heroImage} alt={platform.heroAlt} />
          </div>
          <div className="wrap hero-in">
            <span className="hero-mark" aria-hidden="true">
              <LandingLogo variant="mark-white" />
            </span>
            <div>
              <h1 id="v01-hero-title">
                Volunteer for
                <span className="typed-line">
                  <span className="sr-only"> {WORDS[0]}</span>
                  <Rotor className="typed" items={WORDS} ms={3000} />
                </span>
              </h1>
              <p className="hero-sub">
                {platform.intro}{' '}
                <span {...slot('')}>
                  {registrationOpen ? 'Registration is open now.' : 'Volunteer registration for this intake is now closed.'}
                </span>
              </p>
              <div {...slot('hero-ctas')}>
                {registrationOpen ? (
                  <>
                    <button type="button" className="btn btn-gold" onClick={goToRegister}>
                      Apply to volunteer
                    </button>
                    <button type="button" className="btn btn-ghost-light" onClick={goToStatus}>
                      Already applied? Check status
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-gold" onClick={goToStatus}>
                    Check application status
                  </button>
                )}
              </div>
            </div>
          </div>
          <a className="scroll-cue" href="#about">
            <i />
            Scroll
          </a>
          <Wave />
        </section>

        <section className="intro" id="about" aria-labelledby="v01-intro-title">
          <div className="wrap">
            <h2 id="v01-intro-title">Help run the events Addis Ababa hosts</h2>
            <p>
              Summits, conferences and community days need people on the ground. U-Report Volunteers brings young people into
              the teams that welcome guests, keep sessions moving and help everyone find their way. You register once and
              join a cohort when the next event comes round.
            </p>
            <div className="row">
              <a className="btn btn-forest" href="#roles">See the roles</a>
              <a className="btn btn-outline" href="#how">How it works</a>
            </div>
          </div>
        </section>

        <StatStory />

        <section className="work" id="work" aria-labelledby="v01-work-title">
          <div className="wrap">
            <h2 id="v01-work-title">Recent work</h2>
            <p className="lead">Where U-Reporters have volunteered recently.</p>
          </div>
          <ul className="wrap work-row" tabIndex={0} aria-label="Recent work">
            {recentWork.map((item) => (
              <li key={item.short} className="work-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.image} alt={item.imageAlt} loading="lazy" />
                <div className="work-text">
                  <span className="work-short">{item.short}</span>
                  <h3>{item.name}</h3>
                  <p className="work-meta">
                    {item.when} · {item.where}
                  </p>
                  <p className="work-fact">{item.fact}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="causes" id="roles" aria-labelledby="v01-roles-title">
          <div className="wrap">
            <div className="causes-head">
              <h2 id="v01-roles-title">
                Five roles<span className="light">for every event we support</span>
              </h2>
              <p>Open a role to see what it involves. Every role starts with the same registration.</p>
            </div>
            <RoleStrips registrationOpen={registrationOpen} held={held} onApply={goToRegister} onStatus={goToStatus} />
          </div>
        </section>

        <section className="why" aria-labelledby="v01-why-title">
          <div className="wrap">
            <h2 id="v01-why-title">Why volunteer</h2>
            <p className="lead">What you take home from every event you serve.</p>
            <ul className="why-row">
              {reasons.map((reason) => {
                const Icon = reason.icon;
                return (
                  <li key={reason.title} className="why-item">
                    <Icon className="why-icon" size={24} strokeWidth={1.75} aria-hidden="true" />
                    <strong>{reason.title}</strong>
                    <span>{reason.text}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="how" id="how" aria-labelledby="v01-how-title">
          <div className="wrap how-grid">
            <div>
              <h2 id="v01-how-title">From registration to the event floor</h2>
              <p>
                Register once, on this device. Your registration ID and phone number are all you need to check where your
                application stands.
              </p>
            </div>
            <ol className="steps">
              {STEPS.map(([title, text]) => (
                <li key={title}>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="ur" id="u-report" aria-labelledby="v01-ur-title">
          <div className="wrap">
            <h2 id="v01-ur-title">About U-Report</h2>
            <p className="lead">{uReport.about}</p>
            <div className="ur-grid">
              <div className="ur-plate">
                <span className="ur-num">{uReport.reporters}</span>
                <span className="ur-label">U-Reporters in Ethiopia</span>
              </div>
              <dl className="ur-facts">
                <div>
                  <dt>Worldwide</dt>
                  <dd>U-Report runs in {uReport.countries} countries</dd>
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
          </div>
        </section>

        <section className="orgs" id="apply" aria-labelledby="v01-elig-title">
          <div className="wrap">
            <h2 id="v01-elig-title">Who can apply</h2>
            <p className="sub">Four things to check before you register.</p>
            <ul>
              {eligibility.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {registrationOpen ? (
              <button type="button" {...slot('btn btn-gold')} onClick={goToRegister}>
                Apply to volunteer
              </button>
            ) : (
              <button type="button" {...slot('btn btn-gold')} onClick={goToStatus}>
                Check application status
              </button>
            )}
          </div>
        </section>

        <section className="final" aria-labelledby="v01-final-title">
          <div {...slot('wrap final-in')}>
            <div>
              <h2 id="v01-final-title">{registrationOpen ? 'Ready to volunteer?' : 'Registration is closed'}</h2>
              <p>
                {registrationOpen
                  ? 'Already applied? Check your status anytime with your registration ID and phone number.'
                  : 'We are no longer accepting new volunteer applications. Already applied? Check your status with your registration ID and phone number.'}
              </p>
            </div>
            <div className="row">
              {registrationOpen ? (
                <>
                  <button type="button" className="btn btn-forest" onClick={goToRegister}>
                    Apply to volunteer
                  </button>
                  <button type="button" className="btn btn-outline" onClick={goToStatus}>
                    Check status
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-forest" onClick={goToStatus}>
                  Check application status
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap">
          <div className="foot-grid">
            <div className="foot-brand">
              <span className="foot-plate">
                <LandingLogo variant="full" />
              </span>
              <p className="name">{platform.name}</p>
              <p>{platform.tagline}</p>
            </div>
            <div>
              <h3>Volunteers</h3>
              <ul className="foot-links">
                {registrationOpen ? (
                  <li {...slot('')}>
                    <button type="button" onClick={goToRegister}>Apply to volunteer</button>
                  </li>
                ) : null}
                <li>
                  <button type="button" onClick={goToStatus}>Check status</button>
                </li>
                <li><a href="#roles">Roles</a></li>
                <li><a href="#how">How it works</a></li>
              </ul>
            </div>
            <div>
              <h3>At a glance</h3>
              <ul className="foot-facts">
                {highlights.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.label}>
                      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                      {item.label}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
          <div className="foot-base">
            <span>{uReport.sms}.</span>
            <span>U-Report on Telegram: {uReport.telegram}</span>
          </div>
        </div>
      </footer>

      <button
        type="button"
        className={showTop ? 'to-top on' : 'to-top'}
        aria-label="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' })}
      >
        <ArrowUp size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
