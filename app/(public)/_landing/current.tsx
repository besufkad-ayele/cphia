'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type TouchEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { consumePublicFirstTransition, requestBrandTransition } from '@/app/lib/brand-transition';
import { href } from '@/lib/app-href';
import { useLandingActions } from './content';
import { eligibility, highlights, platform, recentWork, roles, stats, uReport } from './copy';
import { LandingLogo } from './LandingLogo';

const SLIDE_COUNT = 4;
const KNOB = 48;
const ICON_STROKE = 1.75;

const noMotion = 'motion-reduce:transition-none [html[data-motion=off]_&]:transition-none';
const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5C518]';
const pressable = `transition-[background-color,scale] duration-150 active:scale-[0.98] ${noMotion}`;

// One-shot motion for this page. Every animation rests on the visible end state,
// so reduced motion (or slow JS) just shows the finished element.
const motionCss = `
@keyframes cur-pop { from { opacity: 0; transform: scale(0.85); } }
.cur-pop { display: inline-block; transform-origin: left center; animation: cur-pop 320ms ease-out both; animation-delay: calc(var(--i) * 70ms + 150ms); }
@keyframes cur-draw { from { stroke-dashoffset: 24; } to { stroke-dashoffset: 0; } }
.cur-draw path { stroke-dasharray: 24; animation: cur-draw 350ms ease-out both; animation-delay: calc(var(--i) * 120ms + 250ms); }
@keyframes cur-swap { from { opacity: 0; transform: translateY(4px); } }
.cur-swap { animation: cur-swap 220ms ease-out both; }
@keyframes cur-sheen { from { background-position: 100% 0; } to { background-position: 0 0; } }
.cur-sheen {
  background: linear-gradient(100deg, #fff 42%, #f5c518 50%, #fff 58%) 100% 0 / 250% 100% no-repeat;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: cur-sheen 2.4s ease-out 0.8s 3;
}
@media (prefers-reduced-motion: reduce) {
  .cur-pop, .cur-draw path, .cur-swap, .cur-sheen { animation: none; }
}
html[data-motion='off'] :is(.cur-pop, .cur-draw path, .cur-swap, .cur-sheen) { animation: none; }
`;

function motionOff() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function SlideToAction({
  label,
  onComplete,
}: {
  label: string;
  onComplete: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const startX = useRef(0);
  const startOffset = useRef(0);
  const moved = useRef(false);
  const timers = useRef<number[]>([]);
  const [dragging, setDragging] = useState(false);
  const [offset, setOffset] = useState(0);
  const [maxTravel, setMaxTravel] = useState(0);
  const [done, setDone] = useState(false);
  const [touched, setTouched] = useState(false);

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setMaxTravel(Math.max(0, track.clientWidth - KNOB - 8));
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, label]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((id) => window.clearTimeout(id));
  }, []);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const finish = () => {
    if (done) return;
    setDone(true);
    setOffset(maxTravel);
    later(onComplete, 400);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (done) return;
    setDragging(true);
    moved.current = false;
    startX.current = event.clientX;
    startOffset.current = offset;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragging || done) return;
    const dx = event.clientX - startX.current;
    if (Math.abs(dx) > 4) {
      moved.current = true;
      setTouched(true);
    }
    setOffset(Math.min(maxTravel, Math.max(0, startOffset.current + dx)));
  };

  const onPointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (offset >= maxTravel * 0.82) {
      finish();
      return;
    }
    if (!moved.current && !motionOff()) {
      // A tap shows which way the knob goes.
      setOffset(24);
      later(() => setOffset(0), 180);
      return;
    }
    setOffset(0);
  };

  const progress = maxTravel ? offset / maxTravel : 0;
  const settle = dragging ? 'duration-0' : `duration-300 ease-out ${noMotion}`;

  return (
    <div
      ref={trackRef}
      className="relative h-14 w-full overflow-hidden rounded-full border border-white/30 bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-offset-2 has-[button:focus-visible]:outline-[#F5C518]"
    >
      <div
        aria-hidden
        className={`absolute inset-y-0 left-0 rounded-full transition-[width,background-color] ${settle} ${
          done ? 'bg-[#F5C518]' : 'bg-[#F5C518]/35'
        }`}
        style={{ width: `${Math.max(14, progress * 100)}%` }}
      />
      <p
        aria-hidden
        className={`pointer-events-none absolute inset-0 flex items-center justify-center px-16 text-sm font-semibold ${
          done ? 'text-[#1a1a1a]' : 'text-white'
        }`}
        style={{ opacity: done ? 1 : Math.max(0.2, 1 - progress * 1.35) }}
      >
        {done ? (
          <span key="done" className="cur-swap">Opening registration…</span>
        ) : (
          <span className={touched ? undefined : 'cur-sheen'}>{label}</span>
        )}
      </p>
      <button
        type="button"
        aria-label={label}
        disabled={done}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            finish();
          }
        }}
        className={`absolute top-1 left-1 z-10 grid size-12 touch-none place-items-center rounded-full bg-[#F5C518] text-[#1a1a1a] shadow-lg outline-none select-none transition-[transform,scale] hover:bg-[#e6b70f] active:scale-95 disabled:opacity-90 ${settle}`}
        style={{ transform: `translateX(${offset}px)` }}
      >
        <ArrowRight
          aria-hidden
          className={`size-5 transition-[opacity,scale] duration-200 ease-out [grid-area:1/1] ${noMotion} ${done ? 'scale-50 opacity-0' : ''}`}
          strokeWidth={ICON_STROKE}
        />
        <Check
          aria-hidden
          className={`size-5 transition-[opacity,scale] duration-200 ease-out [grid-area:1/1] ${noMotion} ${done ? '' : 'scale-50 opacity-0'}`}
          strokeWidth={2.25}
        />
      </button>
    </div>
  );
}

export function CurrentLanding() {
  const { registrationOpen, registrationKnown, goToRegister, goToStatus } = useLandingActions();
  const [index, setIndex] = useState(0);
  const [eligibilitySeen, setEligibilitySeen] = useState(false);
  if (index === 2 && !eligibilitySeen) setEligibilitySeen(true);
  const touchStart = useRef({ x: 0, y: 0 });
  const last = index === SLIDE_COUNT - 1;
  const applyNext = index === SLIDE_COUNT - 2 && registrationKnown && registrationOpen;
  const pending = registrationKnown ? undefined : true;
  const hideUntilKnown = registrationKnown ? '' : 'invisible';

  const slideTitles = [
    platform.tagline,
    'Recent work',
    'Roles and eligibility',
    registrationOpen ? 'Start your application' : 'Registration closed',
  ];

  const goNext = useCallback(() => {
    setIndex((value) => Math.min(value + 1, SLIDE_COUNT - 1));
  }, []);

  const goBack = useCallback(() => {
    setIndex((value) => Math.max(0, value - 1));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' && !last) goNext();
      if (event.key === 'ArrowLeft') goBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goBack, goNext, last]);

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.changedTouches[0];
    touchStart.current = { x: touch?.clientX ?? 0, y: touch?.clientY ?? 0 };
  };

  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStart.current.x;
    const dy = touch.clientY - touchStart.current.y;
    if (Math.abs(dx) <= Math.abs(dy) || Math.abs(dx) <= 48) return;
    if (dx < 0 && !last) goNext();
    if (dx > 0) goBack();
  };

  return (
    <main className="relative h-dvh overflow-hidden text-white">
      <style>{motionCss}</style>
      <div
        role="img"
        aria-label={platform.heroAlt}
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url('${platform.heroImage}')` }}
      />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#041816]/82 via-[#0b3a34]/76 to-[#041816]/90" />

      <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col px-4 py-4 sm:px-6">
        <header className="flex shrink-0 items-center justify-between gap-3">
          <Link
            href="/"
            aria-label={`${platform.name} home`}
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg ${focusRing}`}
          >
            <LandingLogo variant="mark-white" className="h-10 w-auto" />
            <span className="text-base font-semibold text-white">{platform.name}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={href('/status')}
              onClick={() => {
                if (consumePublicFirstTransition()) {
                  requestBrandTransition({ label: 'Checking application status' });
                }
              }}
              className={`inline-flex h-11 items-center rounded-full bg-white/10 px-3 text-sm font-semibold text-white ring-1 ring-white/30 backdrop-blur-md hover:bg-white/20 active:bg-white/25 sm:px-4 ${pressable} ${focusRing}`}
            >
              Status
            </Link>
            {registrationOpen ? (
              <Link
                href="/register"
                aria-hidden={pending}
                tabIndex={registrationKnown ? undefined : -1}
                onClick={() => {
                  if (consumePublicFirstTransition()) {
                    requestBrandTransition({ label: 'Opening registration' });
                  }
                }}
                className={`inline-flex h-11 items-center gap-2 rounded-full bg-[#F5C518] px-4 text-sm font-semibold text-[#1a1a1a] hover:bg-[#e6b70f] active:bg-[#d9ab0b] ${pressable} ${focusRing} ${hideUntilKnown}`}
              >
                Register
                <ArrowRight className="hidden size-4 sm:block" strokeWidth={ICON_STROKE} />
              </Link>
            ) : null}
          </div>
        </header>

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {`Slide ${index + 1} of ${SLIDE_COUNT}: ${slideTitles[index]}`}
        </p>

        <div
          className="relative mt-4 min-h-0 flex-1 overflow-hidden"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div
            className={`flex h-full transition-transform duration-500 ease-out ${noMotion}`}
            style={{ transform: `translateX(-${index * 100}%)` }}
          >
            <section className="flex h-full w-full shrink-0 flex-col overflow-y-auto pr-1" aria-label="Welcome">
              <div className="my-auto">
                <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
                  {slideTitles[0]}
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
                  {platform.intro}{' '}
                  <span className={hideUntilKnown} aria-hidden={pending}>
                    {registrationOpen ? 'Registration is open now.' : 'Volunteer registration for this intake is now closed.'}
                  </span>
                </p>
                <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/90">
                  {highlights.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.label} className="inline-flex items-center gap-2">
                        <Icon aria-hidden className="size-4 shrink-0 text-[#F5C518]" strokeWidth={ICON_STROKE} />
                        {item.label}
                      </li>
                    );
                  })}
                </ul>
                <dl className="mt-6 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
                  {stats.map(([label, value], i) => (
                    <div key={label} className="rounded-xl border border-white/20 bg-white/10 px-3 py-3 backdrop-blur-sm">
                      <dt className="text-xs text-white/80">{label}</dt>
                      <dd className="mt-1 text-lg font-semibold text-[#F5C518]">
                        <span className="cur-pop" style={{ '--i': i } as CSSProperties}>
                          {value}
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>

            <section className="h-full w-full shrink-0 overflow-y-auto pr-1" aria-label={slideTitles[1]}>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{slideTitles[1]}</h2>
              <p className="mt-2 max-w-3xl leading-7 text-white/85">Where U-Reporters have volunteered recently.</p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {recentWork.map((item) => (
                  <li key={item.short} className="flex overflow-hidden rounded-2xl bg-white/10 backdrop-blur-sm sm:flex-col">
                    <div className="relative w-28 shrink-0 sm:h-32 sm:w-full">
                      <Image src={item.image} alt={item.imageAlt} fill sizes="(min-width: 640px) 33vw, 112px" className="object-cover" />
                    </div>
                    <div className="min-w-0 p-3 sm:p-4">
                      <p className="text-sm font-semibold text-[#F5C518]">{item.short}</p>
                      <h3 className="mt-0.5 text-base leading-snug font-semibold">{item.name}</h3>
                      <p className="mt-1 text-sm text-white/80">
                        {item.when} · {item.where}
                      </p>
                      <p className="mt-1 text-sm text-white/80">{item.fact}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-5 max-w-3xl text-sm leading-6 text-white/80">
                <span className="font-semibold text-white">About U-Report.</span> {uReport.about} {uReport.reporters}{' '}
                U-Reporters in Ethiopia. {uReport.sms}. On Telegram: {uReport.telegram}
              </p>
            </section>

            <section className="h-full w-full shrink-0 overflow-y-auto pr-1" aria-label="Roles and eligibility">
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{slideTitles[2]}</h2>
              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur-sm">
                  <h3 className="text-lg font-semibold">Volunteer roles</h3>
                  <ul className="mt-3 grid gap-1">
                    {roles.map((role) => {
                      const Icon = role.icon;
                      return (
                        <li key={role.label} className="flex items-center gap-3 rounded-lg bg-black/15 px-3 py-3 text-sm font-medium">
                          <Icon aria-hidden className="size-4 shrink-0 text-[#F5C518]" strokeWidth={ICON_STROKE} />
                          {role.label}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur-sm">
                  <h3 className="text-lg font-semibold">Who can apply</h3>
                  <ul className="mt-3 grid gap-1">
                    {eligibility.map((item, i) => (
                      <li key={item} className="flex items-start gap-3 rounded-lg bg-black/15 px-3 py-3 text-sm text-white/85">
                        <Check
                          aria-hidden
                          className={`mt-0.5 size-4 shrink-0 text-[#F5C518] ${eligibilitySeen ? 'cur-draw' : ''}`}
                          style={{ '--i': i } as CSSProperties}
                          strokeWidth={ICON_STROKE}
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            <section
              className="flex h-full w-full shrink-0 flex-col overflow-y-auto px-2 text-center"
              aria-label={slideTitles[3]}
            >
              <div className={`my-auto flex flex-col items-center ${hideUntilKnown}`} aria-hidden={pending}>
                <p className="text-sm font-medium text-[#F5C518]">{platform.name}</p>
                <h2 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
                  {registrationOpen ? 'Ready to volunteer for Ethiopia?' : 'Registration is closed'}
                </h2>
                <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
                  {registrationOpen
                    ? 'Slide below to continue to registration. You register once, get a registration ID, and can check your status anytime.'
                    : 'We are no longer accepting new volunteer applications. Already applied? Check your status with your registration ID and phone number.'}
                </p>
              </div>
            </section>
          </div>
        </div>

        <div className="mt-2 grid shrink-0 gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-center" role="group" aria-label="Slide progress">
            {Array.from({ length: SLIDE_COUNT }, (_, dot) => (
              <button
                key={dot}
                type="button"
                aria-label={`Go to slide ${dot + 1}`}
                aria-current={dot === index ? 'true' : undefined}
                onClick={() => setIndex(dot)}
                className={`group grid h-11 min-w-11 place-items-center rounded-full ${focusRing}`}
              >
                <span
                  aria-hidden
                  className={`block h-2.5 rounded-full transition-[width,background-color] duration-300 ease-out group-active:scale-90 ${noMotion} ${
                    dot === index ? 'w-8 bg-[#F5C518]' : 'w-2.5 bg-white/45 group-hover:bg-white/70'
                  }`}
                />
              </button>
            ))}
          </div>
          {last ? (
            <div className={hideUntilKnown} aria-hidden={pending}>
              {registrationOpen ? (
                <div className="grid gap-2">
                  <SlideToAction label="Slide to start your application" onComplete={goToRegister} />
                  <button
                    type="button"
                    onClick={goToStatus}
                    className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-white/25 text-sm font-semibold text-white/90 hover:bg-white/10 active:bg-white/15 ${pressable} ${focusRing}`}
                  >
                    Already applied? Check status
                    <ArrowRight aria-hidden className="size-4" strokeWidth={ICON_STROKE} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={goToStatus}
                  className={`inline-flex h-14 w-full items-center justify-center gap-2 rounded-full border border-white/30 bg-white/10 text-sm font-semibold text-white backdrop-blur-md hover:bg-white/15 active:bg-white/20 ${pressable} ${focusRing}`}
                >
                  Check application status
                  <ArrowRight aria-hidden className="size-4" strokeWidth={ICON_STROKE} />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={goBack}
                disabled={index === 0}
                className={`inline-flex h-12 items-center gap-2 rounded-full border border-white/40 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-md hover:bg-white/20 active:bg-white/25 disabled:cursor-not-allowed disabled:opacity-40 ${pressable} ${focusRing}`}
              >
                <ArrowLeft aria-hidden className="size-4" strokeWidth={ICON_STROKE} />
                Back
              </button>
              <button
                type="button"
                onClick={goNext}
                className={`inline-flex h-12 items-center gap-2 rounded-full bg-[#F5C518] px-5 text-sm font-semibold text-[#1a1a1a] hover:bg-[#e6b70f] active:bg-[#d9ab0b] ${pressable} ${focusRing}`}
              >
                {applyNext ? (
                  <span key="apply" className="cur-swap inline-flex items-center gap-2">
                    Apply
                    <Check aria-hidden className="size-4" strokeWidth={ICON_STROKE} />
                  </span>
                ) : (
                  <span key="next" className="inline-flex items-center gap-2">
                    Next
                    <ArrowRight aria-hidden className="size-4" strokeWidth={ICON_STROKE} />
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
