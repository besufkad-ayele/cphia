'use client';

/* "How far we go": the scroll-driven set piece on the current landing.
   One gold dot (you) zooms out into rings of people (community, Addis
   Ababa, Ethiopia, Africa), and threads join them into a spider web, the
   proverb ድር ቢያብር አንበሳ ያስር drawn as you read. Five steps, each one
   played with the slow "story" ease, never scrubbed frame by frame. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { levels, recentWork } from './copy';

const RINGS = [
  { r: 0, n: 1 },
  { r: 62, n: 7 },
  { r: 128, n: 15 },
  { r: 200, n: 26 },
  { r: 284, n: 40 },
];
/* how close the camera is at each step: far in on one person, then out */
const ZOOM = [4.4, 2.5, 1.6, 1.18, 1];

type Dot = { k: number; x: number; y: number };
type Thread = { k: number; x1: number; y1: number; x2: number; y2: number };

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildWeb() {
  const rand = seeded(11);
  const dots: Dot[] = [];
  const byRing: Dot[][] = [];
  RINGS.forEach((ring, k) => {
    const row: Dot[] = [];
    for (let i = 0; i < ring.n; i++) {
      const step = (Math.PI * 2) / ring.n;
      const a = i * step + (rand() - 0.5) * step * 0.55 + k * 0.37;
      const r = ring.r * (1 + (rand() - 0.5) * 0.12);
      /* rounded so server and client render identical coordinates */
      const dot = { k, x: Math.round(Math.cos(a) * r * 100) / 100, y: Math.round(Math.sin(a) * r * 100) / 100 };
      row.push(dot);
      dots.push(dot);
    }
    byRing.push(row);
  });

  const threads: Thread[] = [];
  byRing.forEach((row, k) => {
    if (k === 0) return;
    row.forEach((d, i) => {
      /* radial thread to the nearest dot one ring in */
      const inner = byRing[k - 1].reduce((best, c) =>
        Math.hypot(c.x - d.x, c.y - d.y) < Math.hypot(best.x - d.x, best.y - d.y) ? c : best,
      );
      threads.push({ k, x1: inner.x, y1: inner.y, x2: d.x, y2: d.y });
      /* spiral thread to the next dot on the same ring */
      const next = row[(i + 1) % row.length];
      threads.push({ k, x1: d.x, y1: d.y, x2: next.x, y2: next.y });
    });
  });
  return { dots, threads };
}

function still() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const STAGES = [
  { lead: 'It starts with', name: 'one person', text: 'You. One shift, one guest helped, one good impression.' },
  ...levels.map((l) => ({ lead: 'Then', name: l.name, text: l.text })),
];

export function VolunteerWeb() {
  const section = useRef<HTMLElement>(null);
  const [stage, setStage] = useState(0);
  const [calm, setCalm] = useState(false);
  const { dots, threads } = useMemo(buildWeb, []);
  const last = STAGES.length - 1;

  useEffect(() => {
    if (still()) {
      setCalm(true);
      setStage(last);
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = section.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const travel = el.offsetHeight - window.innerHeight;
      const p = travel > 0 ? Math.min(1, Math.max(0, -r.top / travel)) : 1;
      setStage(Math.min(last, Math.floor(p * STAGES.length)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [last]);

  const current = STAGES[stage];

  return (
    <section ref={section} className={calm ? 'cw is-calm' : 'cw'} aria-labelledby="cw-title">
      <div className="cw-stick">
        <div className="cw-grid">
          <div className="cw-copy">
            <h2 id="cw-title" className="cw-title">
              How far one volunteer goes.
            </h2>

            {/* the reading order for assistive tech: every step, always */}
            <ol className="sr-only">
              {STAGES.map((s) => (
                <li key={s.name}>
                  {s.lead} {s.name}. {s.text}
                </li>
              ))}
            </ol>

            <div className="cw-step" key={stage} aria-hidden="true">
              <p className="cw-lockup">
                <span className="cw-lead">{current.lead}</span> <span className="cw-name">{current.name}</span>
              </p>
              <p className="cw-text">{current.text}</p>
            </div>

            <ol className="cw-ticks" aria-hidden="true">
              {STAGES.map((s, i) => (
                <li key={s.name} className={i <= stage ? 'is-on' : undefined} />
              ))}
            </ol>

            <ul className={stage === last ? 'cw-work is-on' : 'cw-work'} aria-label="Where U-Reporters have volunteered recently">
              {recentWork.map((item) => (
                <li key={item.short}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.image} alt={item.imageAlt} loading="lazy" decoding="async" />
                  <div className="cw-work-panel">
                    <p className="cw-work-name">
                      <strong>{item.short}</strong> <span>{item.name}</span>
                    </p>
                    <p className="cw-work-meta">
                      {item.when}, {item.where}. {item.fact}.
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <svg className="cw-svg" viewBox="-320 -320 640 640" aria-hidden="true">
            <g className="cw-zoom" style={{ transform: `scale(${ZOOM[stage]})` }}>
              {RINGS.slice(1).map((ring, i) => (
                <circle
                  key={ring.r}
                  className={i + 1 <= stage ? 'cw-ring is-on' : 'cw-ring'}
                  r={ring.r}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {threads.map((t, i) => (
                <line
                  key={i}
                  className={t.k <= stage ? 'cw-thread is-on' : 'cw-thread'}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  pathLength={1}
                />
              ))}
              {dots.map((d, i) => (
                <circle
                  key={i}
                  className={d.k === 0 ? 'cw-dot cw-you is-on' : d.k <= stage ? 'cw-dot is-on' : 'cw-dot'}
                  cx={d.x}
                  cy={d.y}
                  r={d.k === 0 ? 7 : 3.4}
                  style={{ transitionDelay: d.k <= stage ? `${(i % 12) * 30}ms` : '0ms' }}
                />
              ))}
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
}
