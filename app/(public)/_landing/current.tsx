'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { consumePublicFirstTransition, requestBrandTransition } from '@/app/lib/brand-transition';
import { href } from '@/lib/app-href';
import { useLandingActions } from './content';
import { eligibility, levels, platform, principles, proverb, roles, stats, uReport, voices, volunteerAm } from './copy';
import { VolunteerWeb } from './current-web';
import { LandingLogo } from './LandingLogo';
import './current.css';

/* The headline's gold word climbs the same levels as the web below, then
   rests on the country. */
const SCALE = [...levels.map((l) => l.name), 'Ethiopia'].filter((v, i, a) => a.indexOf(v) === i);
const REST = SCALE.indexOf('Ethiopia');

function still() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/* Groups fade up once, the first time they scroll into view. */
function useReveal() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }),
      { threshold: 0.25 },
    );
    el.querySelectorAll('.cur-rise').forEach((g) => io.observe(g));
    el.classList.add('js');
    return () => io.disconnect();
  }, []);
  return root;
}

/* Climbs community → Addis Ababa → Ethiopia once, then rests. */
function useClimb() {
  const [word, setWord] = useState(REST);
  useEffect(() => {
    if (still()) return;
    setWord(0);
    let i = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      i += 1;
      setWord(i);
      if (i >= REST) window.clearInterval(id);
    }, 1400);
    return () => window.clearInterval(id);
  }, []);
  return word;
}

export function CurrentLanding() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  const root = useReveal();
  const word = useClimb();
  const hero = useRef<HTMLElement>(null);
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const el = hero.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setSolid(!entry.isIntersecting), {
      rootMargin: '-64px 0px 0px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const pending = registrationKnown ? undefined : true;
  const onStatusLink = () => {
    if (consumePublicFirstTransition()) requestBrandTransition({ label: 'Checking application status' });
  };
  const onRegisterLink = () => {
    if (consumePublicFirstTransition()) requestBrandTransition({ label: 'Opening registration' });
  };

  const actions = (
    <div className="cur-actions" data-pending={pending} aria-hidden={pending}>
      {registrationOpen ? (
        <button type="button" className="cur-btn" onClick={goToRegister}>
          Register now
          <ArrowRight aria-hidden strokeWidth={2} />
        </button>
      ) : null}
      <button type="button" className="cur-textlink" onClick={goToStatus}>
        Check status
      </button>
    </div>
  );

  return (
    <main ref={root} className="cur">
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Jost:wght@300;400;600;700&display=swap"
      />
      <link
        rel="stylesheet"
        precedence="default"
        href={`https://fonts.googleapis.com/css2?family=Noto+Sans+Ethiopic:wght@300;700&display=swap&text=${encodeURIComponent(
          volunteerAm + proverb.am,
        )}`}
      />

      <header className={solid ? 'cur-head is-solid' : 'cur-head'}>
        <div className="cur-wrap cur-head-in">
          <Link href="/" className="cur-brand" aria-label={`${platform.name} home`}>
            <LandingLogo variant="mark-white" className="cur-brand-mark" />
            <span translate="no">{platform.name}</span>
          </Link>
          <nav className="cur-head-actions" aria-label="Application">
            <Link href={href('/status')} onClick={onStatusLink} className="cur-navlink">
              Status
            </Link>
            {registrationOpen ? (
              <Link
                href="/register"
                onClick={onRegisterLink}
                className="cur-btn cur-btn-sm"
                data-pending={pending}
                aria-hidden={pending}
              >
                Register
              </Link>
            ) : null}
          </nav>
        </div>
      </header>

      {/* 1. Immersive: the photo, and a two-weight lockup whose gold word climbs */}
      <section ref={hero} className="cur-hero" aria-labelledby="cur-title">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="cur-hero-img" src={platform.heroImage} alt={platform.heroAlt} fetchPriority="high" />
        <div className="cur-wrap cur-hero-in">
          <p className="cur-am" lang="am">
            {volunteerAm}
          </p>
          <h1 id="cur-title" className="cur-lockup">
            <span className="cur-lockup-bold">Volunteer</span>
            <span className="cur-lockup-light">
              for{' '}
              <span className="cur-climb" aria-hidden="true">
                {SCALE.map((w, i) => (
                  <span key={w} className={i === word ? 'is-on' : undefined}>
                    {w.replace(/^Your /, 'your ')}
                  </span>
                ))}
              </span>
              <span className="sr-only">Ethiopia</span>
            </span>
          </h1>
          <p className="cur-lede">{platform.intro}</p>
          <p className="cur-urgent" data-pending={pending} aria-hidden={pending}>
            {registrationOpen
              ? 'Registration is open now. It takes about five minutes.'
              : 'Registration for this intake is closed. You can still check your status.'}
          </p>
          {actions}
        </div>
      </section>

      {/* 2. Breath: what volunteering is, said plainly, centred */}
      <section className="cur-band cur-paper" aria-labelledby="cur-why">
        <div className="cur-measure cur-center cur-rise">
          <h2 id="cur-why" className="sr-only">
            What volunteering means
          </h2>
          <p className="cur-principles">
            {principles.map((p, i) => (
              <span key={p.title} className={i === principles.length - 1 ? 'is-key' : undefined} style={{ '--i': i } as CSSProperties}>
                {p.title}.
              </span>
            ))}
          </p>
          <p className="cur-principles-sub">{principles.map((p) => p.text).join(' ')}</p>
          <figure className="cur-proverb">
            <blockquote>
              <p lang="am" className="cur-proverb-am">
                “{proverb.am}”
              </p>
              <p className="cur-proverb-en">“{proverb.en}”</p>
            </blockquote>
            <figcaption>{proverb.source}</figcaption>
          </figure>
        </div>
      </section>

      {/* 3. Set piece: one person, zooming out into a web */}
      <VolunteerWeb />

      {/* 4. Breath: the numbers, heavy over light */}
      <section className="cur-band cur-paper" aria-labelledby="cur-numbers">
        <div className="cur-wrap cur-rise">
          <h2 id="cur-numbers" className="cur-sub">
            U-Report, <span>in numbers</span>
          </h2>
          <dl className="cur-stats">
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 5. In their words: real photo + flat panel. Hidden until there are real quotes. */}
      {voices.length > 0 ? (
        <section className="cur-band cur-paper cur-voices" aria-labelledby="cur-voices">
          <div className="cur-wrap cur-rise">
            <h2 id="cur-voices" className="cur-sub">
              In their <span>words</span>
            </h2>
            <ul className="cur-voice-list">
              {voices.map((v) => (
                <li key={v.name + v.event}>
                  <figure className="cur-voice">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={v.image} alt={v.imageAlt} loading="lazy" decoding="async" />
                    <div className="cur-voice-panel">
                      <blockquote>
                        <p>“{v.quote}”</p>
                      </blockquote>
                      <figcaption>
                        <strong>{v.name}</strong>, {v.role}, {v.event}
                      </figcaption>
                    </div>
                  </figure>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* 6. Bookend: what you can do, and the one action */}
      <section className="cur-band cur-forest cur-join" aria-labelledby="cur-join">
        <div className="cur-wrap cur-rise">
          <h2 id="cur-join" className="cur-lockup cur-lockup-sm">
            <span className="cur-lockup-bold">{registrationOpen ? 'Bring what' : 'Registration'}</span>
            <span className="cur-lockup-light">
              {registrationOpen ? (
                <>
                  you <span className="cur-gold">can do</span>.
                </>
              ) : (
                <>is closed for now.</>
              )}
            </span>
          </h2>
          <div className="cur-cols">
            <div>
              <h3 className="cur-label">Roles</h3>
              <ul className="cur-plain">
                {roles.map((role) => (
                  <li key={role.label}>{role.label}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="cur-label">Who can apply</h3>
              <ul className="cur-checks">
                {eligibility.map((item, i) => (
                  <li key={item} style={{ '--i': i } as CSSProperties}>
                    <Check aria-hidden strokeWidth={2.25} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="cur-urgent" data-pending={pending} aria-hidden={pending}>
            {registrationOpen
              ? 'It takes about five minutes. One registration per person, on one device.'
              : 'Already applied? Check your status with your registration ID and phone number.'}
          </p>
          {actions}
          <p className="cur-about">
            <span className="cur-about-lead">About U-Report.</span> {uReport.about} {uReport.sms}. On Telegram:{' '}
            <code translate="no">{uReport.telegram}</code>
          </p>
        </div>
      </section>
    </main>
  );
}
