'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Globe, HeartHandshake, Presentation, Users, type LucideIcon } from 'lucide-react';
import { CphiaLogo } from '@/components/brand/cphia-logo';
import { eligibility, event, highlights, reasons, roles, stats, useLandingActions } from '../../content';

import './styles.css';

const WORDS = ['CPHIA 2026', 'health security', 'Africa', 'Addis Ababa'];

const TAGS = roles.map((role) => {
  const [lead, rest] = role.label.split(' & ');
  return [`${lead} &`, rest] as const;
});

const STAT_STORY: { icon: LucideIcon; cap: string; tone: string }[] = [
  { icon: Users, cap: 'delegates and health leaders to welcome in Addis Ababa', tone: 'var(--forest)' },
  { icon: Globe, cap: 'countries meeting at the 5th International Conference on Public Health in Africa', tone: 'var(--green)' },
  { icon: Presentation, cap: 'sessions, from plenaries to technical panels and innovation exhibitions', tone: 'var(--bronze)' },
  { icon: HeartHandshake, cap: 'volunteers on the CPHIA-26 team. You could be one of them.', tone: 'var(--forest-950)' },
];

const ROLE_COPY = [
  'Be the first face delegates meet. Help them get registered and accredited so they can get into the conference.',
  'Keep plenaries and technical panels running on time, from the hall doors to the speaker seats.',
  'Work alongside the protocol team to receive and guide VIPs and official delegations.',
  'Support the media and digital team as CPHIA 2026 is reported to the continent and beyond.',
  'Help 30,000+ delegates find their way around the Addis International Convention Center.',
];

const ROLE_TONES = ['var(--forest)', 'var(--green)', 'var(--bronze)', 'var(--forest-950)', 'var(--crimson)'];

const STEPS: [string, string][] = [
  ['Register on this device', 'One registration, one device, one person. Fill it in on the phone you will keep using.'],
  ['Get your registration ID', 'You receive it when your registration goes through. Keep it somewhere safe.'],
  ['Check your status', 'Use your registration ID and phone number to see where your application stands.'],
  ['Serve 21–27 November in Addis', 'Volunteers are in Addis Ababa from 21 to 27 November 2026, around the five conference days.'],
];

const still = () =>
  document.documentElement.dataset.motion === 'off' ||
  matchMedia('(prefers-reduced-motion: reduce)').matches;

function Tagline() {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'out' | 'enter'>('idle');

  useEffect(() => {
    const timeouts = new Set<number>();
    let raf = 0;
    const interval = window.setInterval(() => {
      if (still()) {
        setIndex((i) => (i + 1) % TAGS.length);
        return;
      }
      setPhase('out');
      const id = window.setTimeout(() => {
        timeouts.delete(id);
        setIndex((i) => (i + 1) % TAGS.length);
        setPhase('enter');
        raf = requestAnimationFrame(() => {
          raf = requestAnimationFrame(() => setPhase('idle'));
        });
      }, 500);
      timeouts.add(id);
    }, 3200);
    return () => {
      clearInterval(interval);
      timeouts.forEach((id) => clearTimeout(id));
      cancelAnimationFrame(raf);
    };
  }, []);

  const [lead, rest] = TAGS[index];
  return (
    <span className="tagline" aria-hidden="true">
      <span className={phase === 'idle' ? undefined : phase}>
        {lead} <b>{rest}</b>
      </span>
    </span>
  );
}

function TypedWord() {
  const [text, setText] = useState(WORDS[0]);

  useEffect(() => {
    let timeout = 0;
    let wi = 0;
    let ci = WORDS[0].length;
    let deleting = true;
    const later = (fn: () => void, ms: number) => {
      timeout = window.setTimeout(fn, ms);
    };
    const tick = () => {
      if (still()) {
        wi = (wi + 1) % WORDS.length;
        ci = WORDS[wi].length;
        deleting = true;
        setText(WORDS[wi]);
        return later(tick, 3000);
      }
      const word = WORDS[wi];
      if (!deleting) {
        ci++;
        setText(word.slice(0, ci));
        if (ci >= word.length) {
          deleting = true;
          return later(tick, 2200);
        }
        return later(tick, 90);
      }
      ci--;
      setText(word.slice(0, ci));
      if (ci <= 0) {
        deleting = false;
        wi = (wi + 1) % WORDS.length;
        return later(tick, 300);
      }
      later(tick, 45);
    };
    later(tick, still() ? 3000 : 2200);
    return () => clearTimeout(timeout);
  }, []);

  return (
    <span className="typed-line">
      <span className="typed">{text}</span>
      <span className="caret" aria-hidden="true" />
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
  const grid = useRef<HTMLDivElement>(null);
  const nums = useRef<(HTMLDivElement | null)[]>([]);
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    const fmt = new Intl.NumberFormat('en-US');
    const parsed = stats.map(([, value]) => ({
      target: Number(value.replace(/\D/g, '')),
      suffix: value.replace(/[\d,]/g, ''),
    }));
    let active = -1;
    let countRaf = 0;
    let scrollRaf = 0;
    let ticking = false;

    const countUp = (i: number) => {
      const el = nums.current[i];
      if (!el) return;
      const { target, suffix } = parsed[i];
      cancelAnimationFrame(countRaf);
      if (still()) {
        el.textContent = fmt.format(target) + suffix;
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 1400);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = fmt.format(Math.round(target * eased)) + (t === 1 ? suffix : '');
        if (t < 1) countRaf = requestAnimationFrame(step);
      };
      step(start);
    };

    const setStat = (i: number) => {
      if (i === active) return;
      active = i;
      setCurrent(i);
      countUp(i);
    };

    const update = () => {
      const el = section.current;
      const g = grid.current;
      if (!el || !g) return;
      const r = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / total));
      if (r.top < window.innerHeight * 0.6 && active === -1) setStat(0);
      if (r.top <= 0) setStat(Math.min(stats.length - 1, Math.floor(p * stats.length)));
      g.style.setProperty('--panel-w', (38 + p * 20).toFixed(2) + '%');
      g.style.setProperty('--panel-h', (34 + p * 26).toFixed(2) + '%');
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
      cancelAnimationFrame(countRaf);
      cancelAnimationFrame(scrollRaf);
    };
  }, []);

  return (
    <section className="deliver" id="numbers" ref={section} aria-labelledby="v01-deliver-title">
      <div className="deliver-stick">
        <div className="wrap deliver-grid" ref={grid}>
          <div className="deliver-copy">
            <h2 id="v01-deliver-title">CPHIA 2026 in numbers</h2>
            <div className="stat" aria-live="polite">
              {stats.map(([label], i) => (
                <div key={label} className={i === Math.max(0, current) ? 'stat-item on' : 'stat-item'}>
                  <div
                    className="stat-num"
                    ref={(el) => {
                      nums.current[i] = el;
                    }}
                  >
                    0
                  </div>
                  <p className="stat-cap">{STAT_STORY[i].cap}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="stat-panel">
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
                  <Icon className="field-icon" strokeWidth={1.25} />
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

function RoleStrips({ registrationOpen, onApply, onStatus }: { registrationOpen: boolean; onApply: () => void; onStatus: () => void }) {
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
              <Icon className="acc-icon" strokeWidth={1.25} aria-hidden="true" />
              <h3>{role.label}</h3>
              <p>{ROLE_COPY[i]}</p>
              <div className="acc-foot">
                <button type="button" className="round" aria-label={cta} onClick={registrationOpen ? onApply : onStatus}>
                  <ArrowRight size={20} aria-hidden="true" />
                </button>
                <small>{cta}</small>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Variant() {
  const { registrationOpen, goToRegister, goToStatus } = useLandingActions();
  const [solid, setSolid] = useState(false);
  const [showTop, setShowTop] = useState(false);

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
        href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800&display=swap"
        precedence="default"
      />

      <header className={solid ? 'header solid' : 'header'}>
        <div className="wrap header-in">
          <a className="brand" href="#top" aria-label="CPHIA 2026 Volunteers, back to top">
            <span className="brand-mark">
              <CphiaLogo variant="mark" priority alt="" />
            </span>
            <span className="brand-text">
              <span className="brand-name">CPHIA 2026 Volunteers</span>
              <Tagline />
            </span>
          </a>
          <nav className="nav" aria-label="Main">
            <a className="link" href="#about">About</a>
            <a className="link" href="#roles">Roles</a>
            <a className="link" href="#how">How it works</a>
            <a className="link" href="#venue">Venue</a>
            <button type="button" className={registrationOpen ? 'link status-link' : 'btn btn-gold'} onClick={goToStatus}>
              {registrationOpen ? 'Status' : 'Check status'}
            </button>
            {registrationOpen ? (
              <button type="button" className="btn btn-gold" onClick={goToRegister}>
                Register
              </button>
            ) : null}
          </nav>
        </div>
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="v01-hero-title">
          <div className="hero-bg" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={event.heroImage} alt="" />
          </div>
          <div className="wrap hero-in">
            <span className="hero-mark">
              <CphiaLogo variant="mark" alt="" />
            </span>
            <div>
              <h1 id="v01-hero-title" aria-label="Volunteer for CPHIA 2026">
                Volunteer for <TypedWord />
              </h1>
              <p className="hero-sub">
                Join {event.hosts} in welcoming 30,000+ health leaders to Addis Ababa, {event.dates}.
                {registrationOpen ? ' Register once, on this device, for the CPHIA-26 volunteer cohort.' : ' Volunteer registration for this intake is now closed.'}
              </p>
              <div className="hero-ctas">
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
            <h2 id="v01-intro-title">Be part of a historic public health gathering</h2>
            <p>
              The {event.edition} meets under the theme “{event.theme}.” It is hosted by {event.hosts} at the {event.venue},
              {' '}{event.dates}. Volunteers help deliver a world-class experience in Addis Ababa.
            </p>
            <div className="row">
              <a className="btn btn-forest" href="#roles">See the roles</a>
              <a className="btn btn-outline" href="#how">How it works</a>
            </div>
          </div>
        </section>

        <StatStory />

        <section className="causes" id="roles" aria-labelledby="v01-roles-title">
          <div className="wrap">
            <div className="causes-head">
              <h2 id="v01-roles-title">
                Five roles<span className="light">one conference to run well</span>
              </h2>
              <p>Tap a strip to open it. Every role starts with the same registration.</p>
            </div>
            <RoleStrips registrationOpen={registrationOpen} onApply={goToRegister} onStatus={goToStatus} />
          </div>
        </section>

        <section className="why" aria-labelledby="v01-why-title">
          <div className="wrap">
            <h2 id="v01-why-title">Why volunteer</h2>
            <p className="lead">What you take home from five days at the AICC.</p>
            <ul className="why-row">
              {reasons.map((reason) => {
                const Icon = reason.icon;
                return (
                  <li key={reason.title} className="why-item">
                    <Icon className="why-icon" strokeWidth={1.5} aria-hidden="true" />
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
              <h2 id="v01-how-title">From registration to the conference floor</h2>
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

        <section className="venue" id="venue" aria-labelledby="v01-venue-title">
          <div className="wrap">
            <h2 id="v01-venue-title">Where and when</h2>
            <p className="lead">Five conference days in Addis Ababa, with volunteers on site from 21 November.</p>
            <div className="venue-grid">
              <div className="venue-plate">
                <span className="venue-days">23–27</span>
                <span className="venue-month">November 2026</span>
                <ul>
                  {highlights.slice(1).map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.label}>
                        <Icon size={18} aria-hidden="true" />
                        {item.label}
                      </li>
                    );
                  })}
                </ul>
              </div>
              <dl className="venue-facts">
                <div>
                  <dt>Conference</dt>
                  <dd>{event.edition}</dd>
                </div>
                <div>
                  <dt>Theme</dt>
                  <dd>{event.theme}</dd>
                </div>
                <div>
                  <dt>Hosts</dt>
                  <dd>{event.hosts}</dd>
                </div>
                <div>
                  <dt>Conference dates</dt>
                  <dd>{event.dates}</dd>
                </div>
                <div>
                  <dt>Volunteer period</dt>
                  <dd>21–27 November 2026, in Addis Ababa</dd>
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
              <button type="button" className="btn btn-gold" onClick={goToRegister}>
                Apply to volunteer
              </button>
            ) : (
              <button type="button" className="btn btn-gold" onClick={goToStatus}>
                Check application status
              </button>
            )}
          </div>
        </section>

        <section className="final" aria-labelledby="v01-final-title">
          <div className="wrap final-in">
            <div>
              <h2 id="v01-final-title">
                {registrationOpen ? 'Ready to represent Ethiopia and the continent?' : 'Registration is closed'}
              </h2>
              <p>
                {registrationOpen
                  ? 'Applications close soon. Already applied? Check your status anytime.'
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
                <CphiaLogo variant="full" />
              </span>
              <p className="name">CPHIA 2026 Volunteers</p>
              <p>{event.edition}</p>
            </div>
            <div>
              <h3>Volunteers</h3>
              <ul>
                {registrationOpen ? (
                  <li>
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
              <h3>The conference</h3>
              <ul>
                {highlights.map((item) => (
                  <li key={item.label}>{item.label}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="foot-base">
            <span>Hosted by {event.hosts}.</span>
            <span>Theme: {event.theme}</span>
          </div>
        </div>
      </footer>

      <button
        type="button"
        className={showTop ? 'to-top on' : 'to-top'}
        aria-label="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' })}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M9 15V4M4 8l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>
    </div>
  );
}
