'use client';

/* The landing page. It grew out of the landing lab's five experiments, and
 * each section still sits inside the scope class of the variant it came from,
 * so it keeps that stylesheet: .v-02 for soft.css, .v-04 for bold.css, .cur
 * for hero-and-map.css. landing.css (scoped .v-05) sets the shared palette
 * and faces, joins the seams, and styles what is the page's own.
 *
 *   nav, hero, stats, phone journey            soft (hero photos and heading are the page's own)
 *   five roles                                 photo strips
 *   how it works, recent work                  bold
 *   why volunteer                              full screen photo cards
 *   how far one volunteer goes                 the dot map, as a dimmed backdrop
 *   closing message and footer                 one framed block */

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, ArrowUpRight, CalendarCheck, Check, ChevronDown, IdCard, Smartphone, Users } from 'lucide-react';
import { LandingLogo } from './LandingLogo';
import { useLandingActions } from './content';
import { cop32, highlights, platform, reasons, recentWork, roles, stats, uReport, why } from './copy';
import { HeroBackdrop } from './hero-backdrop';
import { settleAfterPass } from './settle';
import { VolunteerWeb } from './volunteer-web';

import './hero-and-map.css';
import './bold.css';
import './soft.css';
import './landing.css';

const WORDMARK = 'VOLUNTEER'.split('');
const WORDS = ['Ethiopia', 'Addis Ababa', 'the next summit', 'your community', 'Africa'];

/* bold's horizontal steps */
const HOW = [
  { icon: Smartphone, title: 'Register on this device', text: 'Fill in the form right here, once. One registration, one device, one person.' },
  { icon: IdCard, title: 'Get your registration ID', text: 'Keep it. Come back any time with your ID and phone number to check your status.' },
  { icon: Users, title: 'Get placed', text: 'You are placed in a cohort, then a team, and given your shifts.' },
  { icon: CalendarCheck, title: 'Check in on the day', text: 'Check in when you arrive. Your shifts and hours are logged against your registration.' },
];

/* soft's phone journey */
const STEPS = [
  { h: 'Your details', p: 'Name, phone number and 16-digit FAN, plus a passport-style photo for your volunteer ID.' },
  { h: 'One device, one person', p: 'The phone holds one registration, so you confirm the details are yours before you submit.' },
  { h: 'Your registration ID', p: 'It arrives straight away. Your status reads under review until the team has looked at it.' },
  { h: 'Approved, with a shift', p: 'Your cohort, team and first shift appear here. Check in on the day and your hours are logged.' },
];

const ROLE_COPY = [
  'Be the first face guests meet. Help them get registered and accredited so they can get inside.',
  'Keep sessions and panels running on time, from the hall doors to the speaker seats.',
  'Work alongside the protocol team to receive and guide VIPs and official delegations.',
  'Support the media and digital team as the event is reported to the country and beyond.',
  'Help guests find their way around the venue, from the gate to the right hall.',
];
/* every photo on the page is used once; the hero's four never come back */
/* how long each role stays open when phones advance them on their own */
const ROLE_CYCLE_MS = 5000;
const ROLE_PHOTOS = [
  '/landing/people/arrivals.jpg',
  '/landing/people/session-speaker.jpg',
  '/landing/urban-corridor.jpg',
  '/landing/people/broadcast.jpg',
  '/landing/addis-ababa.jpg',
];
/* one photo per reason, in the order of copy.ts reasons */
const WHY_PHOTOS = [
  '/landing/people/plenary-screen.jpg',
  '/landing/people/taking-notes.jpg',
  '/landing/people/speaking-up.jpg',
  '/landing/people/cohort-room.jpg',
];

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

/* The light that follows the pointer over a card: the position is live, so it is set from JS
   on whichever [data-glow] card the pointer is over. */
function followPointer(e: PointerEvent) {
  const card = (e.target as HTMLElement).closest<HTMLElement>('[data-glow]');
  if (!card || e.pointerType !== 'mouse') return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', `${e.clientX - r.left}px`);
  card.style.setProperty('--my', `${e.clientY - r.top}px`);
}

function StatNum({ count, suffix }: { count: number; suffix: string }) {
  return (
    <div className="num">
      <span data-count={count}>{fmt(count)}</span>
      {suffix ? <span className="sfx">{suffix}</span> : null}
    </div>
  );
}

/* Five roles as origins' strips, each one a photo: pointing at a strip (or focusing or
   tapping it) opens it to the photo, the role and its button. */
function RoleStrips({ registrationOpen, held, onApply, onStatus }: {
  registrationOpen: boolean;
  held: boolean;
  onApply: () => void;
  onStatus: () => void;
}) {
  const [open, setOpen] = useState(0);
  const [cycling, setCycling] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const picked = useRef(false);
  const stopCycle = useRef(() => {});

  /* Phones have no hover, so while the strips are on screen they advance on their
     own, one role every ROLE_CYCLE_MS, until the first tap hands over control. */
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 860px)');
    let visible = false;
    let timer: number | undefined;
    const sync = () => {
      const run = mq.matches && visible && !picked.current && !motionOff();
      setCycling(run);
      if (run && timer === undefined) {
        timer = window.setInterval(() => {
          if (!document.hidden) setOpen((i) => (i + 1) % roles.length);
        }, ROLE_CYCLE_MS);
      } else if (!run && timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    };
    const io = new IntersectionObserver(
      ([en]) => {
        visible = en.isIntersecting;
        sync();
      },
      { threshold: 0.5 },
    );
    io.observe(row.current!);
    mq.addEventListener('change', sync);
    stopCycle.current = () => {
      picked.current = true;
      sync();
    };
    return () => {
      io.disconnect();
      clearInterval(timer);
      mq.removeEventListener('change', sync);
    };
  }, []);
  const choose = (i: number) => {
    stopCycle.current();
    setOpen(i);
  };

  return (
    <section className="band roles-strips" id="roles" aria-labelledby="v05-roles-title">
      <div className="wrap">
        <div className="rs-head">
          <h2 className="h2 reveal" id="v05-roles-title">Five roles, <em>one</em> registration.</h2>
          <p className="lede reveal d2">
            <span className="rs-hint-hover">Point at a role</span>
            <span className="rs-hint-touch">Tap a role</span> to see what it involves. Every role starts with the same registration.
          </p>
        </div>
      </div>
      <div className={cycling ? 'rs-row cycling' : 'rs-row'} ref={row}>
          {roles.map(({ icon: Icon, label }, i) => {
            const id = `v05-role-${i}`;
            return (
              <div key={label} className={i === open ? 'rs-strip open' : 'rs-strip'} onMouseEnter={() => setOpen(i)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ROLE_PHOTOS[i]} alt="" loading="lazy" decoding="async" />
                {/* fills while a phone waits to show the next role */}
                {i === open ? <i className="rs-timer" aria-hidden="true" /> : null}
                <button
                  type="button"
                  className="rs-tab"
                  aria-expanded={i === open}
                  aria-controls={id}
                  onClick={() => choose(i)}
                  onFocus={() => choose(i)}
                >
                  <span className="rs-n">{pad(i + 1)}</span>
                  <Icon className="rs-icon" strokeWidth={1.75} aria-hidden />
                  <span className="rs-label">{label}</span>
                </button>
                <div className="rs-body" id={id}>
                  <span className="rs-count">Role {pad(i + 1)} of {pad(roles.length)}</span>
                  <h3>{label}</h3>
                  <p>{ROLE_COPY[i]}</p>
                  <button
                    type="button"
                    className={'btn btn-gold' + (held ? ' rs-held' : '')}
                    aria-hidden={held || undefined}
                    onClick={registrationOpen ? onApply : onStatus}
                  >
                    {registrationOpen ? 'Apply to volunteer' : 'Check your status'}
                    <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
                  </button>
                </div>
              </div>
            );
          })}
      </div>
    </section>
  );
}

export function Landing() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  /* CTA slots hold their space, invisibly, until we know whether registration is open */
  const hold = registrationKnown ? undefined : true;

  const root = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const burger = useRef<HTMLButtonElement>(null);
  const howRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const [word, setWord] = useState({ cur: 0, prev: -1 });
  const [step, setStep] = useState(1);
  /* the phone journey has been scrolled through once (see settle.ts) */
  const [journeyPassed, setJourneyPassed] = useState(false);
  const journeyPassedRef = useRef(false);

  /* menu: Escape closes it and gives focus back to the burger; the page behind stops scrolling */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !root.current?.querySelector('.menu-open')) return;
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

  /* nav goes solid once past the hero */
  useEffect(() => {
    const io = new IntersectionObserver((e) => setSolid(!e[0].isIntersecting), { rootMargin: '-80px 0px 0px 0px' });
    io.observe(heroRef.current!);
    return () => io.disconnect();
  }, []);

  /* The scrollbar track shows the page's base colour, which left a white strip beside the dark
     sections. Match the base to the section beside the scrollbar, and the thumb to its tone. */
  useEffect(() => {
    const html = document.documentElement;
    let raf = 0;
    let last = '';
    const rgb = (c: string) => {
      const n = c.match(/[\d.]+/g)?.map(Number) ?? [];
      const srgb = c.startsWith('color(');
      return { r: srgb ? n[0] * 255 : n[0], g: srgb ? n[1] * 255 : n[1], b: srgb ? n[2] * 255 : n[2], a: n[3] ?? 1 };
    };
    const paint = () => {
      raf = 0;
      let el = document.elementFromPoint(html.clientWidth - 2, window.innerHeight / 2) as HTMLElement | null;
      while (el) {
        const bg = getComputedStyle(el).backgroundColor;
        if (rgb(bg).a > 0.9) break;
        el = el.parentElement;
      }
      if (!el) return;
      const bg = getComputedStyle(el).backgroundColor;
      if (bg === last) return;
      last = bg;
      const { r, g, b } = rgb(bg);
      const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
      html.style.backgroundColor = bg;
      html.style.scrollbarColor = dark
        ? 'color-mix(in srgb, #c8a24a 45%, transparent) transparent'
        : 'color-mix(in srgb, #1a5e3a 34%, transparent) transparent';
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
      html.style.backgroundColor = '';
      html.style.scrollbarColor = '';
    };
  }, []);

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

  /* Reveals for both source vocabularies (bold .rv, soft .reveal), with count-up on the stat tiles */
  useEffect(() => {
    const el = root.current!;
    const reduced = motionOff();
    const frames = new Set<number>();
    const timers = new Set<number>();
    setReady(true);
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
    };
  }, []);

  /* bold's how it works: vertical scroll drives the track sideways. Wide screens glide with
     the scroll; phones move one whole card at a time, so a card is never half on screen. */
  useEffect(() => {
    const how = howRef.current!;
    const track = trackRef.current!;
    const bar = barRef.current!;
    if (motionOff()) {
      how.classList.add('static');
      return () => how.classList.remove('static');
    }
    /* the section's height comes from CSS; only the track distance is measured, and only
       when the width changes, since height-only resizes are the mobile URL bar */
    const sticky = track.parentElement as HTMLElement;
    const phone = window.matchMedia('(max-width: 700px)');
    let dist = 0;
    let width = -1;
    let raf = 0;
    let alive = true;
    const update = () => {
      raf = 0;
      if (how.classList.contains('passed')) return;
      const r = how.getBoundingClientRect();
      const span = how.offsetHeight - sticky.offsetHeight;
      const p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
      let x = p * dist;
      if (phone.matches) {
        const items = Array.from(track.children) as HTMLElement[];
        const i = Math.min(items.length - 1, Math.round(p * (items.length - 1)));
        x = Math.min(dist, items[i].offsetLeft - items[0].offsetLeft);
      }
      track.style.transform = `translate3d(${(-x).toFixed(1)}px,0,0)`;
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
    const stopSettle = settleAfterPass(how, () => {
      how.classList.add('passed');
      track.style.transform = '';
    });
    return () => {
      alive = false;
      stopSettle();
      how.classList.remove('passed');
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', size);
      if (raf) cancelAnimationFrame(raf);
      track.style.transform = '';
      bar.style.transform = '';
    };
  }, []);

  /* Phone journey: the steps and the phone are both pinned (side by side on wide screens,
     stacked on phones), and how far you have scrolled through the journey picks the step */
  const journeyProgress = () => {
    const journey = root.current!.querySelector<HTMLElement>('.phone-section .journey')!;
    const span = journey.offsetHeight - window.innerHeight * 0.8;
    return { journey, span };
  };
  useEffect(() => {
    let raf = 0;
    const follow = () => {
      raf = 0;
      if (journeyPassedRef.current) return;
      const { journey, span } = journeyProgress();
      const top = journey.getBoundingClientRect().top;
      const p = span > 0 ? Math.min(0.999, Math.max(0, (window.innerHeight * 0.2 - top) / span)) : 0;
      setStep(Math.floor(p * STEPS.length) + 1);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(follow);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    follow();
    const stopSettle = settleAfterPass(root.current!.querySelector<HTMLElement>('.phone-section')!, () => {
      journeyPassedRef.current = true;
      flushSync(() => {
        setJourneyPassed(true);
        setStep(STEPS.length);
      });
    });
    return () => {
      stopSettle();
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  /* a dot scrolls to its step, so the words and the screen stay in step; once the
     journey has settled there is no scroll to drive, so it just shows that screen */
  const pickScreen = (n: number) => {
    if (journeyPassedRef.current) {
      setStep(n);
      return;
    }
    const { journey, span } = journeyProgress();
    const top = journey.getBoundingClientRect().top + window.scrollY;
    const p = (n - 0.5) / STEPS.length;
    window.scrollTo({ top: top - window.innerHeight * 0.2 + p * span, behavior: motionOff() ? 'auto' : 'smooth' });
  };

  const closeOnLink = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('a, button')) setMenuOpen(false);
  };

  const soft = 'v-02' + (ready ? ' is-ready' : '');
  const bold = 'v-04' + (ready ? ' js' : '');
  const [heroStat, ...restStats] = STATS;

  return (
    <div className="v-05" ref={root}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..400&family=Geist:wght@300..900&family=Geist+Mono&family=Plus+Jakarta+Sans:wght@400..700&display=swap"
        precedence="default"
      />

      <div className={soft + (menuOpen ? ' menu-open' : '')}>
        <nav className={`nav${solid ? ' is-solid' : ''}`} aria-label="Main">
          <a className="brand" href="#top" aria-label={`${platform.name}, back to top`}>
            <LandingLogo className="brand-mark" />
            <span>{platform.name}</span>
          </a>
          <ul className="nav-links">
            <li><a href="#cop32">COP32</a></li>
            <li><a href="#roles">Roles</a></li>
            <li><a href="#how">How it works</a></li>
            <li><a href="#why">Why volunteer</a></li>
            <li><a href="#work">Recent work</a></li>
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
            aria-controls="v05-menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span></span><span></span>
          </button>
        </nav>

        <div className="menu-scrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />
        <div className="menu" id="v05-menu" aria-hidden={!menuOpen} inert={!menuOpen} onClick={closeOnLink}>
          <ul>
            {[
              ['#cop32', 'About COP32'],
              ['#roles', 'Roles'],
              ['#how', 'How it works'],
              ['#why', 'Why volunteer'],
              ['#work', 'Recent work'],
            ].map(([to, label]) => (
              <li key={to}>
                <a href={to}>{label} <ArrowRight aria-hidden strokeWidth={1.5} /></a>
              </li>
            ))}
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
          <section className="hero" ref={heroRef} aria-labelledby="v05-hero-title">
            <div className="hero-media">
              <HeroBackdrop />
            </div>
            <div className="wrap hero-inner">
              <h1 className="hero-head" id="v05-hero-title">
                <span className="sr-only">{platform.tagline}</span>
                <span className="wordmark" aria-hidden="true">
                  {WORDMARK.map((ch, i) => (
                    <span className="l" style={vars({ '--i': i })} key={i}>
                      <i>{ch}</i>
                    </span>
                  ))}
                </span>
                <span className="for" aria-hidden="true">
                  for{' '}
                  <span className="rot">
                    {WORDS.map((w, i) => (
                      <span className={'w' + (i === word.cur ? ' on' : i === word.prev ? ' was' : '')} key={w}>
                        {letters(w)}
                      </span>
                    ))}
                  </span>
                </span>
              </h1>
              <p className="hero-sub">
                {platform.intro}{' '}
                <span aria-hidden={hold} data-hold={hold}>
                  {registrationOpen ? 'Registration is open.' : 'Volunteer registration for this intake is now closed.'}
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

          <section className="cop32" id="cop32" aria-labelledby="v05-cop32-title">
            <div className="wrap cop32-grid">
              <h2 className="h2 reveal" id="v05-cop32-title">COP32 is <em>coming home</em>.</h2>
              <div className="cop32-copy">
                {cop32.paragraphs.map((text, i) => (
                  <p key={i} className={`reveal d${i + 1}${i === 1 ? ' cop32-lead' : ''}`}>{text}</p>
                ))}
              </div>
            </div>
          </section>

          <section className="stats" aria-labelledby="v05-stats-title">
            <div className="wrap">
              <div className="stats-panel reveal">
                <div className="stats-head">
                  <h2 id="v05-stats-title">Young people, <em>speaking up</em>.</h2>
                  <p>{uReport.about}</p>
                </div>
                <div className="tiles" onPointerMove={followPointer}>
                  <div className="tile reveal d1">
                    <div className="tile-in" data-glow>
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
                      <div className="tile-in" data-glow>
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

          <RoleStrips registrationOpen={registrationOpen} held={Boolean(hold)} onApply={goToRegister} onStatus={goToStatus} />
        </main>
      </div>

      <div className={bold}>
        <section className="how" id="how" aria-labelledby="v05-how-title" ref={howRef}>
          <div className="how-sticky">
            <div className="how-track" ref={trackRef}>
              <div className="how-intro">
                <h2 className="h2" id="v05-how-title">Register once. <em>Show up</em> on the day.</h2>
                <p>Four steps from this page to the event floor.</p>
              </div>
              {HOW.map((s, i) => {
                const Icon = s.icon;
                return (
                  <article className="step" key={s.title}>
                    <span className="big" aria-hidden="true">{pad(i + 1)}</span>
                    <span className="step-icon" aria-hidden="true">
                      <Icon size={24} strokeWidth={1.75} />
                    </span>
                    <div>
                      <h3>{s.title}</h3>
                      <p>{s.text}</p>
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
      </div>

      <div className={soft}>
        <section className={`band phone-section${journeyPassed ? ' passed' : ''}`} aria-labelledby="v05-phone-title">
          <div className="wrap">
            <div className="journey">
              {/* one pinned unit on phones, so the words and the phone leave together;
                  invisible to the layout on wide screens, where each pins on its own */}
              <div className="journey-stage">
                {/* the heading pins with the steps, so it stays on screen through the scene */}
                <div className="journey-text">
                  <h2 className="h2 reveal" id="v05-phone-title">What it looks like on <em>your phone</em>.</h2>
                  <ol className="steps">
                    {STEPS.map((s, i) => (
                      <li key={s.h} className={`step${step === i + 1 ? ' active' : ''}${i + 1 < step ? ' done' : ''}`} data-step={i + 1}>
                        <h3>{s.h}</h3>
                        <p>{s.p}</p>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="phone-col" data-step={step}>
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
                  <div className="keep-scrolling" aria-hidden="true" data-on={!journeyPassed && step < STEPS.length}>
                    Keep scrolling <ChevronDown strokeWidth={1.75} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="why-stage" id="why" aria-labelledby="v05-why-title">
          <div className="wrap why-top">
            <h2 className="h2 reveal" id="v05-why-title">Why <em>volunteer</em>?</h2>
            <p className="lede reveal d2">{why.lede}</p>
            <blockquote className="why-face reveal d3">
              <p className="why-face-title">{why.face}</p>
              <p>{why.faceText}</p>
            </blockquote>
            <p className="why-intro reveal d4">{why.intro}</p>
          </div>
          <div className="why-cards" onPointerMove={followPointer}>
            {reasons.map(({ title, text }, i) => (
              <article key={title} className={`why-card reveal d${i + 1}`} data-glow>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={WHY_PHOTOS[i]} alt="" loading="lazy" decoding="async" />
                <span className="why-n">{pad(i + 1)}</span>
                <div className="why-copy">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </article>
            ))}
          </div>
          <p className="wrap why-closing reveal">{why.closing}</p>
        </section>
      </div>

      <div className="cur">
        <VolunteerWeb />
      </div>

      <div className={bold}>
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
      </div>

      <div className={soft}>
        <footer className="site-foot" aria-labelledby="v05-join-title">
          <div className="sf-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="sf-photo" src="/landing/people/hall-aisle.jpg" alt="" loading="lazy" />
            <div className="sf-cta reveal" aria-hidden={hold} data-hold={hold}>
              {registrationOpen ? (
                <>
                  <h2 id="v05-join-title">Ready to represent Ethiopia <em>and the continent</em>?</h2>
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
                  <h2 id="v05-join-title">Registration is <em>closed</em>.</h2>
                  <p>We are no longer accepting new volunteer applications. Already applied? Check your status with your registration ID and phone number.</p>
                  <div className="hero-ctas">
                    <button type="button" className="btn btn-gold" onClick={goToStatus}>
                      Check application status <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="sf-card">
              <div className="sf-brand">
                <div className="sf-lockup">
                  <LandingLogo className="sf-logo" />
                  <span>{platform.name}</span>
                </div>
                <p className="sf-line">Volunteer cohorts for <em>summits, conferences</em> and community days.</p>
              </div>
              <nav className="sf-col" aria-label="Volunteers">
                <h3>Volunteers</h3>
                <ul>
                  <li><a href="#cop32">COP32</a></li>
                  <li><a href="#roles">Roles</a></li>
                  <li><a href="#how">How it works</a></li>
                  <li><a href="#why">Why volunteer</a></li>
                  <li><a href="#work">Recent work</a></li>
                </ul>
              </nav>
              <div className="sf-col">
                <h3>Recent work</h3>
                <ul>
                  {recentWork.map((w) => (
                    <li key={w.short}><a href="#work">{w.short}, {w.when}</a></li>
                  ))}
                </ul>
              </div>
              <div className="sf-col">
                <h3>U-Report</h3>
                <ul>
                  <li>{uReport.reporters} U-Reporters</li>
                  <li>{uReport.sms}</li>
                  <li>Telegram <span className="sf-mono">{uReport.telegram}</span></li>
                </ul>
              </div>
              <div className="sf-base">
                <span>U-Report is run by UNICEF with the Ministry of Women and Social Affairs.</span>
                <span>Photos of Addis Ababa and the African Union corridor: Ethiopia Nation Branding.</span>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
