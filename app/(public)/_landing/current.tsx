'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { consumePublicFirstTransition, requestBrandTransition } from '@/app/lib/brand-transition';
import { href } from '@/lib/app-href';
import { useLandingActions } from './content';
import { eligibility, levels, platform, principles, proverb, recentWork, roles, stats, uReport } from './copy';
import { LandingLogo } from './LandingLogo';
import './current.css';

/* One page, one left edge. Each section is a full screen that fades in as a
   single group the first time it scrolls into view. */

function useReveal() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const groups = [...el.querySelectorAll<HTMLElement>('.cur-group')];
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.2 },
    );
    groups.forEach((g) => io.observe(g));
    el.classList.add('js');
    return () => io.disconnect();
  }, []);

  return root;
}

export function CurrentLanding() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  const root = useReveal();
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
        <button type="button" className="cur-btn cur-btn-primary" onClick={goToRegister}>
          Register now
          <ArrowRight aria-hidden strokeWidth={2} />
        </button>
      ) : null}
      <button type="button" className="cur-btn cur-btn-quiet" onClick={goToStatus}>
        Check status
      </button>
    </div>
  );

  return (
    <main ref={root} className="cur">
      <link
        rel="stylesheet"
        precedence="default"
        href={`https://fonts.googleapis.com/css2?family=Noto+Sans+Ethiopic:wght@600&display=swap&text=${encodeURIComponent(proverb.am)}`}
      />

      <header className={solid ? 'cur-head is-solid' : 'cur-head'}>
        <div className="cur-wrap cur-head-in">
          <Link href="/" className="cur-brand" aria-label={`${platform.name} home`}>
            <LandingLogo variant="mark-white" className="cur-brand-mark" />
            <span translate="no">{platform.name}</span>
          </Link>
          <nav className="cur-head-actions" aria-label="Application">
            <Link href={href('/status')} onClick={onStatusLink} className="cur-link">
              Status
            </Link>
            {registrationOpen ? (
              <Link
                href="/register"
                onClick={onRegisterLink}
                className="cur-btn cur-btn-primary cur-btn-sm"
                data-pending={pending}
                aria-hidden={pending}
              >
                Register
              </Link>
            ) : null}
          </nav>
        </div>
      </header>

      {/* 1. Welcome */}
      <section ref={hero} className="cur-screen cur-hero" aria-labelledby="cur-title">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="cur-hero-img" src={platform.heroImage} alt={platform.heroAlt} fetchPriority="high" />
        <div className="cur-wrap cur-hero-in cur-group">
          <h1 id="cur-title" className="cur-display">
            Volunteer for <mark>Ethiopia</mark>.
          </h1>
          <p className="cur-lede">{platform.intro}</p>
          <p className="cur-urgent" data-pending={pending} aria-hidden={pending}>
            {registrationOpen
              ? 'Registration is open now. It takes about five minutes.'
              : 'Registration for this intake is closed. You can still check your status.'}
          </p>
          {actions}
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

      {/* 2. Principles */}
      <section className="cur-screen cur-dark" aria-labelledby="cur-why">
        <div className="cur-wrap cur-group">
          <h2 id="cur-why" className="cur-kicker">
            Why people volunteer
          </h2>
          <ol className="cur-principles">
            {principles.map((p, i) => (
              <li key={p.title} style={{ '--i': i } as CSSProperties}>
                <p className="cur-principle">{p.title}.</p>
                <p className="cur-body">{p.text}</p>
              </li>
            ))}
          </ol>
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

      {/* 3. At every level */}
      <section className="cur-screen cur-light" aria-labelledby="cur-levels">
        <div className="cur-wrap cur-group">
          <h2 id="cur-levels" className="cur-title">
            Representing the country, at every level.
          </h2>
          <ol className="cur-levels">
            {levels.map((level, i) => {
              const last = i === levels.length - 1;
              return (
                <li key={level.name} className={last ? 'is-top' : undefined}>
                  <p className="cur-level-name">{level.name}</p>
                  <p className="cur-body">{level.text}</p>
                  {last ? (
                    <ul className="cur-work" aria-label="Where U-Reporters have volunteered recently">
                      {recentWork.map((item) => (
                        <li key={item.short}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={item.image} alt={item.imageAlt} loading="lazy" decoding="async" />
                          <div>
                            <p className="cur-work-name">
                              <strong>{item.short}</strong> {item.name}
                            </p>
                            <p className="cur-work-meta">
                              {item.when}, {item.where}. {item.fact}.
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* 4. Join */}
      <section className="cur-screen cur-dark cur-join" aria-labelledby="cur-join">
        <div className="cur-wrap cur-group">
          <h2 id="cur-join" className="cur-title">
            {registrationOpen ? 'Bring what you can do.' : 'Registration is closed for now.'}
          </h2>
          <div className="cur-cols">
            <div>
              <h3 className="cur-kicker">Roles</h3>
              <ul className="cur-plain">
                {roles.map((role) => (
                  <li key={role.label}>{role.label}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="cur-kicker">Who can apply</h3>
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
