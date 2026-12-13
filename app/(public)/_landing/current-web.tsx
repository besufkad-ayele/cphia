'use client';

/* "How far one volunteer goes": the scroll-driven set piece on the current
   landing. A real dot map in kilometres around Meskel Square (built by
   scripts/build-landing-map.mjs): one gold dot (you), your neighbourhood
   threaded to you like a web, then the camera pulls out to Addis Ababa,
   Ethiopia and Africa. Five steps, each flown with a slow ease; the zoom
   interpolates logarithmically so a 1000× pull-out still feels even. */

import { useEffect, useRef, useState } from 'react';
import { levels, recentWork } from './copy';
import map from './map-dots.json';

type Level = (typeof map.levels)[number];
type Camera = { cx: number; cy: number; half: number };

const VIEW = 100; /* viewBox is -100..100 */

function cameraFor(bbox: number[], pad: number): Camera {
  const [x0, y0, x1, y1] = bbox;
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, half: (Math.max(x1 - x0, y1 - y0) / 2) * pad };
}

const CAMERAS: Camera[] = [
  { cx: 0, cy: 0, half: 1.1 },
  ...map.levels.map((l: Level) => cameraFor(l.bbox, l.key === 'community' ? 1.15 : 1.08)),
];

const STAGES = [
  { lead: 'It starts with', name: 'one person', text: 'You. One shift, one guest helped, one good impression.' },
  ...levels.map((l) => ({ lead: 'Then', name: l.name, text: l.text })),
];

function still() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const ease = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export function VolunteerWeb() {
  const section = useRef<HTMLElement>(null);
  const world = useRef<SVGGElement>(null);
  const you = useRef<SVGCircleElement>(null);
  const cam = useRef<Camera>(CAMERAS[0]);
  const [stage, setStage] = useState(0);
  const [calm, setCalm] = useState(false);
  const last = STAGES.length - 1;
  const community = map.levels[0];

  /* place the world under the camera */
  const paint = (c: Camera) => {
    cam.current = c;
    const k = VIEW / c.half;
    world.current?.setAttribute('transform', `scale(${k}) translate(${-c.cx} ${-c.cy})`);
    /* the gold dot keeps one size on screen at every zoom */
    you.current?.setAttribute('r', String((3.4 / k).toPrecision(4)));
  };

  /* scroll position picks the step */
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

  /* fly the camera to the step */
  useEffect(() => {
    const target = CAMERAS[stage];
    if (calm || still()) {
      paint(target);
      return;
    }
    const from = cam.current;
    const start = performance.now();
    const ms = 1300;
    let raf = 0;
    const tick = (now: number) => {
      const t = ease(Math.min(1, (now - start) / ms));
      paint({
        cx: from.cx + (target.cx - from.cx) * t,
        cy: from.cy + (target.cy - from.cy) * t,
        half: from.half * Math.pow(target.half / from.half, t),
      });
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage, calm]);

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

          <figure className="cw-figure">
            <svg className="cw-svg" viewBox="-100 -100 200 200" aria-hidden="true">
              <g ref={world} transform={`scale(${VIEW / CAMERAS[0].half})`}>
                {/* your community, threaded to you; only up close, where the threads read */}
                <g className={stage === 1 || stage === 2 ? 'cw-layer is-on' : 'cw-layer'}>
                  {community.dots.map(([x, y], i) => (
                    <line key={i} className="cw-thread" x1={0} y1={0} x2={x} y2={y} vectorEffect="non-scaling-stroke" />
                  ))}
                </g>
                {map.levels.map((l: Level, i) => (
                  <g key={l.key} className={`cw-layer cw-${l.key}${stage >= i + 1 ? ' is-on' : ''}`}>
                    {l.path ? <path className="cw-outline" d={l.path} vectorEffect="non-scaling-stroke" /> : null}
                    {l.dots.map(([x, y], j) => (
                      <circle key={j} cx={x} cy={y} r={l.r} />
                    ))}
                  </g>
                ))}
                <circle ref={you} className="cw-you" cx={0} cy={0} r={(3.4 * CAMERAS[0].half) / VIEW} />
              </g>
            </svg>
            <figcaption className="cw-credit">Map: Natural Earth, © OpenStreetMap contributors</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
