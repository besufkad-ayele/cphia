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
import { highlights, platform, recentWork, roles, stats, uReport } from './copy';
import { HeroBackdrop } from './hero-backdrop';
import { settleAfterPass } from './settle';
import { VolunteerWeb } from './volunteer-web';
import { landingLangs, landingWords, type LandingLang, type LandingWords } from './words';
import { savedLocale, saveLocale } from '@/app/lib/locale-pref';

import './hero-and-map.css';
import './bold.css';
import './soft.css';
import './landing.css';

/* the same five rotating words and four steps in every language */
const WORD_COUNT = landingWords.en.words.length;
const STEP_COUNT = landingWords.en.steps.length;

/* bold's horizontal steps, in the order of words.ts how */
const HOW_ICONS = [Smartphone, IdCard, Users, CalendarCheck];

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
const emph = ([before, mid, after]: [string, string, string]) => (
  <>
    {before}<em>{mid}</em>{after}
  </>
);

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
function RoleStrips({ t, registrationOpen, held, onApply, onStatus }: {
  t: LandingWords;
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
          <h2 className="h2 reveal" id="v05-roles-title">{emph(t.rolesTitle)}</h2>
          <p className="lede reveal d2">
            <span className="rs-hint-hover">{t.rolesHover}</span>
            <span className="rs-hint-touch">{t.rolesTouch}</span>{t.rolesRest}
          </p>
        </div>
      </div>
      <div className={cycling ? 'rs-row cycling' : 'rs-row'} ref={row}>
          {roles.map(({ icon: Icon }, i) => {
            const label = t.roles[i];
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
                  <span className="rs-count">{t.roleOf(pad(i + 1), pad(roles.length))}</span>
                  <h3>{label}</h3>
                  <p>{t.roleCopy[i]}</p>
                  <button
                    type="button"
                    className={'btn btn-gold' + (held ? ' rs-held' : '')}
                    aria-hidden={held || undefined}
                    onClick={registrationOpen ? onApply : onStatus}
                  >
                    {registrationOpen ? t.apply : t.myStatus}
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
  const [lang, setLang] = useState<LandingLang>('en');
  const t = landingWords[lang];
  const [menuOpen, setMenuOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const [word, setWord] = useState({ cur: 0, prev: -1 });
  const [step, setStep] = useState(1);
  /* the phone journey has been scrolled through once (see settle.ts) */
  const [journeyPassed, setJourneyPassed] = useState(false);
  const journeyPassedRef = useRef(false);

  useEffect(() => {
    const saved = savedLocale(landingLangs);
    if (saved) setLang(saved);
  }, []);
  const switchLang = () => {
    setLang(t.switchLang);
    saveLocale(t.switchLang);
  };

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
      setWord((w) => ({ cur: n % WORD_COUNT, prev: w.cur }));
      if (n < WORD_COUNT) t = window.setTimeout(tick, 2800);
    };
    const onVisible = () => {
      clearTimeout(t);
      if (!document.hidden && n < WORD_COUNT) t = window.setTimeout(tick, 2800);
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
      setStep(Math.floor(p * STEP_COUNT) + 1);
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
        setStep(STEP_COUNT);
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
    const p = (n - 0.5) / STEP_COUNT;
    window.scrollTo({ top: top - window.innerHeight * 0.2 + p * span, behavior: motionOff() ? 'auto' : 'smooth' });
  };

  const closeOnLink = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('a, button')) setMenuOpen(false);
  };

  const soft = 'v-02' + (ready ? ' is-ready' : '');
  const bold = 'v-04' + (ready ? ' js' : '');
  const [heroStat, ...restStats] = STATS;

  return (
    <div className="v-05" ref={root} lang={lang}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..400&family=Geist:wght@300..900&family=Geist+Mono&family=Plus+Jakarta+Sans:wght@400..700&display=swap"
        precedence="default"
      />

      <div className={soft + (menuOpen ? ' menu-open' : '')}>
        <nav className={`nav${solid ? ' is-solid' : ''}`} aria-label="Main">
          <a className="brand" href="#top" aria-label={t.backToTop(platform.name)}>
            <LandingLogo className="brand-mark" />
            <span>{platform.name}</span>
          </a>
          <ul className="nav-links">
            <li><a href="#cop32">{t.nav.cop32}</a></li>
            <li><a href="#roles">{t.nav.roles}</a></li>
            <li><a href="#how">{t.nav.how}</a></li>
            <li><a href="#why">{t.nav.why}</a></li>
            <li><a href="#work">{t.nav.work}</a></li>
          </ul>
          <button type="button" className="nav-lang" lang={t.switchLang} onClick={switchLang}>{t.switchTo}</button>
          {registrationOpen ? (
            <button type="button" className="btn btn-gold nav-cta" onClick={goToRegister} aria-hidden={hold} data-hold={hold}>{t.register}</button>
          ) : (
            <button type="button" className="btn btn-gold nav-cta" onClick={goToStatus}>{t.checkStatus}</button>
          )}
          <button
            ref={burger}
            type="button"
            className="burger"
            aria-label={menuOpen ? t.closeMenu : t.openMenu}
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
              ['#cop32', t.nav.about],
              ['#roles', t.nav.roles],
              ['#how', t.nav.how],
              ['#why', t.nav.why],
              ['#work', t.nav.work],
            ].map(([to, label]) => (
              <li key={to}>
                <a href={to}>{label} <ArrowRight aria-hidden strokeWidth={1.5} /></a>
              </li>
            ))}
          </ul>
          <div className="menu-ctas">
            {registrationOpen ? (
              <button type="button" className="btn btn-forest" onClick={goToRegister} aria-hidden={hold} data-hold={hold}>
                {t.apply} <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
              </button>
            ) : null}
            <button type="button" className="text-link" onClick={goToStatus}>{t.myStatus}</button>
          </div>
        </div>

        <main id="top" inert={menuOpen}>
          <section className="hero" ref={heroRef} aria-labelledby="v05-hero-title">
            <div className="hero-media">
              <HeroBackdrop alt={t.heroAlt} />
            </div>
            <div className="wrap hero-inner">
              <h1 className="hero-head" id="v05-hero-title">
                <span className="sr-only">{t.tagline}</span>
                <span className="wordmark" aria-hidden="true">
                  {[...t.wordmark].map((ch, i) => (
                    <span className="l" style={vars({ '--i': i })} key={i}>
                      <i>{ch === ' ' ? '\u00a0' : ch}</i>
                    </span>
                  ))}
                </span>
                <span className="for" aria-hidden="true">
                  {t.for ? `${t.for} ` : null}
                  <span className="rot">
                    {t.words.map((w, i) => (
                      <span className={'w' + (i === word.cur ? ' on' : i === word.prev ? ' was' : '')} key={w}>
                        {letters(w)}
                      </span>
                    ))}
                  </span>
                </span>
              </h1>
              <p className="hero-sub">
                {t.intro}{' '}
                <span aria-hidden={hold} data-hold={hold}>
                  {registrationOpen ? t.open : t.closed}
                </span>
              </p>
              <div className="hero-ctas" aria-hidden={hold} data-hold={hold}>
                {registrationOpen ? (
                  <>
                    <button type="button" className="btn btn-gold" onClick={goToRegister}>
                      {t.apply} <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={goToStatus}>
                      {t.myStatus} <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-gold" onClick={goToStatus}>
                    {t.applicationStatus} <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                  </button>
                )}
              </div>
              <div className="hero-foot">
                <ul className="facts">
                  {highlights.map(({ icon: Icon }, i) => (
                    <li key={i}><Icon aria-hidden strokeWidth={1.75} />{t.highlights[i]}</li>
                  ))}
                </ul>
                <span className="scroll-cue">{t.scroll} <i></i></span>
              </div>
            </div>
          </section>

          <section className="cop32" id="cop32" aria-labelledby="v05-cop32-title">
            <div className="wrap cop32-grid">
              <h2 className="h2 reveal" id="v05-cop32-title">{emph(t.cop32Title)}</h2>
              <div className="cop32-copy">
                {t.cop32.map((text, i) => (
                  <p key={i} className={`reveal d${i + 1}${i === 1 ? ' cop32-lead' : ''}`}>{text}</p>
                ))}
              </div>
            </div>
          </section>

          <section className="stats" aria-labelledby="v05-stats-title">
            <div className="wrap">
              <div className="stats-panel reveal">
                <div className="stats-head">
                  <h2 id="v05-stats-title">{emph(t.statsTitle)}</h2>
                  <p>{t.uReportAbout}</p>
                </div>
                <div className="tiles" onPointerMove={followPointer}>
                  <div className="tile reveal d1">
                    <div className="tile-in" data-glow>
                      <div className="tile-meta">{t.stats[0]}</div>
                      <div>
                        <StatNum count={heroStat.count} suffix={heroStat.suffix} />
                        <p className="tile-label">{t.sms}{t.stop}</p>
                      </div>
                      <i className="tile-bar" aria-hidden="true" />
                    </div>
                  </div>
                  {restStats.map((s, i) => (
                    <div key={s.label} className={`tile reveal d${i + 2}${i === restStats.length - 1 ? ' tile-wide' : ''}`}>
                      <div className="tile-in" data-glow>
                        <div className="tile-meta">{t.stats[i + 1]}</div>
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

          <RoleStrips t={t} registrationOpen={registrationOpen} held={Boolean(hold)} onApply={goToRegister} onStatus={goToStatus} />
        </main>
      </div>

      <div className={bold}>
        <section className="how" id="how" aria-labelledby="v05-how-title" ref={howRef}>
          <div className="how-sticky">
            <div className="how-track" ref={trackRef}>
              <div className="how-intro">
                <h2 className="h2" id="v05-how-title">{emph(t.howTitle)}</h2>
                <p>{t.howLede}</p>
              </div>
              {t.how.map((s, i) => {
                const Icon = HOW_ICONS[i];
                return (
                  <article className="step" key={i}>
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
                  <h2 className="h2 reveal" id="v05-phone-title">{emph(t.phoneTitle)}</h2>
                  <ol className="steps">
                    {t.steps.map((s, i) => (
                      <li key={i} className={`step${step === i + 1 ? ' active' : ''}${i + 1 < step ? ' done' : ''}`} data-step={i + 1}>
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
                    aria-label={t.phone.aria}
                  >
                    <div className="screen">
                      <div className="scr scr-1">
                        <div className="scr-top"><span>9:41</span><span>{t.phone.register}</span></div>
                        <h4>{t.phone.details}</h4>
                        <div>
                          <div className="mini-label">{t.phone.fullName}</div>
                          <div className="field"><b>{t.phone.name}</b></div>
                        </div>
                        <div>
                          <div className="mini-label">{t.phone.phone}</div>
                          <div className="field"><span className="muted">+251</span><b>91 234 5678</b></div>
                        </div>
                        <div>
                          <div className="mini-label">{t.phone.fan}</div>
                          <div className="field"><b>6140 2287 5512 9034</b><span className="caret" /></div>
                        </div>
                        <div className="photo-row">
                          <span className="avatar">{t.phone.initial}</span>
                          <span><strong>{t.phone.photo}</strong><small>{t.phone.added}</small></span>
                          <i className="tick"><Check strokeWidth={1.75} /></i>
                        </div>
                        <div className="p-btn">{t.phone.continue}</div>
                      </div>

                      <div className="scr scr-2">
                        <div className="scr-top"><span>9:43</span><span>{t.phone.confirm}</span></div>
                        <div className="device-glyph"><Smartphone aria-hidden strokeWidth={1.75} /></div>
                        <h4>{t.phone.oneDevice}</h4>
                        <p className="scr-note">{t.phone.deviceNote}</p>
                        <div className="confirm">
                          <span><i className="tick"><Check strokeWidth={1.75} /></i>{t.phone.myself}</span>
                          <span><i className="tick"><Check strokeWidth={1.75} /></i>{t.phone.onlyOne}</span>
                        </div>
                        <div className="p-btn">{t.phone.submit}</div>
                      </div>

                      <div className="scr scr-3">
                        <div className="scr-top"><span>9:44</span><span>{t.phone.submitted}</span></div>
                        <h4>{t.phone.received}</h4>
                        <div className="id-card">
                          <small>{t.phone.regId}</small>
                          <strong>048213</strong>
                          <span>{t.phone.name}</span>
                        </div>
                        <div className="status-row">
                          <span>{t.phone.status}</span>
                          <b className="pending"><i />{t.phone.review}</b>
                        </div>
                        <p className="scr-note">{t.phone.idNote}</p>
                        <div className="p-btn p-btn-line">{t.phone.save}</div>
                      </div>

                      <div className="scr scr-4">
                        <div className="scr-top"><span>9:46</span><span>{t.phone.status}</span></div>
                        <div className="status-row">
                          <span>{t.phone.id} 048213</span>
                          <b className="state">
                            <i><Check strokeWidth={1.75} /></i>
                            <span className="state-label">
                              <span className="was">{t.phone.review}</span>
                              <span className="now">{t.phone.approved}</span>
                            </span>
                          </b>
                        </div>
                        <h4>{t.phone.youAreIn}</h4>
                        <div className="sched">
                          <div className="sched-head">{t.phone.cohort}</div>
                          <div className="sched-row"><span className="sched-k">{t.phone.shift}</span><span>{t.phone.shiftValue}</span></div>
                          <div className="sched-row"><span className="sched-k">{t.phone.team}</span><span>{t.phone.teamValue}</span></div>
                        </div>
                        <div className="field"><span className="muted">{t.phone.venue}</span><b>{t.phone.venueValue}</b></div>
                        <p className="scr-note">{t.phone.dayNote}</p>
                      </div>
                    </div>
                  </div>
                  <div className="dots">
                    {t.steps.map((s, i) => (
                      <button
                        key={i}
                        type="button"
                        aria-label={t.showScreen(i + 1, s.h)}
                        aria-pressed={step === i + 1}
                        onClick={() => pickScreen(i + 1)}
                      >
                        <i />
                      </button>
                    ))}
                  </div>
                  <div className="keep-scrolling" aria-hidden="true" data-on={!journeyPassed && step < STEP_COUNT}>
                    {t.keepScrolling} <ChevronDown strokeWidth={1.75} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="why-stage" id="why" aria-labelledby="v05-why-title">
          <div className="wrap why-top">
            <h2 className="h2 reveal" id="v05-why-title">{emph(t.whyTitle)}</h2>
            <p className="lede reveal d2">{t.why.lede}</p>
            <blockquote className="why-face reveal d3">
              <p className="why-face-title">{t.why.face}</p>
              <p>{t.why.faceText}</p>
            </blockquote>
            <p className="why-intro reveal d4">{t.why.intro}</p>
          </div>
          <div className="why-cards" onPointerMove={followPointer}>
            {t.reasons.map(({ title, text }, i) => (
              <article key={i} className={`why-card reveal d${i + 1}`} data-glow>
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
          <p className="wrap why-closing reveal">{t.why.closing}</p>
        </section>
      </div>

      <div className="cur">
        <VolunteerWeb t={t} />
      </div>

      <div className={bold}>
        <section className="work" id="work" aria-labelledby="v05-work-title">
          <div className="wrap work-head rv">
            <h2 className="h2" id="v05-work-title">{emph(t.workTitle)}</h2>
          </div>
          <ul className="work-list">
            {recentWork.map((w, i) => (
              <li className="job" key={w.short}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={w.image} alt={t.work[i].imageAlt} width={1600} height={900} loading="lazy" decoding="async" />
                <div className="wrap job-in rv">
                  <h3>
                    <span className="job-short">{w.short}</span>
                    <span className="job-name">{t.work[i].name}</span>
                  </h3>
                  <p className="job-meta mono">
                    {t.work[i].when} · {t.work[i].where}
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
                  <h2 id="v05-join-title">{emph(t.joinTitle)}</h2>
                  <p>{t.joinText}</p>
                  <div className="hero-ctas">
                    <button type="button" className="btn btn-gold" onClick={goToRegister}>
                      {t.apply} <span className="knob"><ArrowUpRight strokeWidth={1.75} /></span>
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={goToStatus}>
                      {t.myStatus} <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2 id="v05-join-title">{emph(t.closedTitle)}</h2>
                  <p>{t.closedText}</p>
                  <div className="hero-ctas">
                    <button type="button" className="btn btn-gold" onClick={goToStatus}>
                      {t.applicationStatus} <span className="knob"><ArrowRight strokeWidth={1.75} /></span>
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
                <p className="sf-line">{emph(t.footLine)}</p>
              </div>
              <nav className="sf-col" aria-label={t.footVolunteers}>
                <h3>{t.footVolunteers}</h3>
                <ul>
                  <li><a href="#cop32">{t.nav.cop32}</a></li>
                  <li><a href="#roles">{t.nav.roles}</a></li>
                  <li><a href="#how">{t.nav.how}</a></li>
                  <li><a href="#why">{t.nav.why}</a></li>
                  <li><a href="#work">{t.nav.work}</a></li>
                </ul>
              </nav>
              <div className="sf-col">
                <h3>{t.footWork}</h3>
                <ul>
                  {recentWork.map((w, i) => (
                    <li key={w.short}><a href="#work">{w.short}{t.comma}{t.work[i].when}</a></li>
                  ))}
                </ul>
              </div>
              <div className="sf-col">
                <h3>{t.footUReport}</h3>
                <ul>
                  <li>{t.reporters}</li>
                  <li>{t.sms}</li>
                  <li>{t.telegram} <span className="sf-mono">{uReport.telegram}</span></li>
                </ul>
              </div>
              <div className="sf-base">
                <span>{t.runBy}</span>
                <span>{t.photos}</span>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
