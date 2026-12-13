'use client';

/* The current landing's hero backdrop, in four modes. copy.ts sets the
   default; the lab panel can switch modes and plug in its own photos or
   video for a preview. Light by construction: one image loads eagerly, the
   rest after it; video only plays while on screen, never on data saver or
   with reduced motion, and always shows its poster first. */

import { useEffect, useRef, useState } from 'react';
import { hero, type HeroMode } from './copy';

type Props = {
  mode: HeroMode;
  photos: string[];
  video: string;
};

function still() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function saveData() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(c?.saveData);
}

function Sequence({ photos }: { photos: string[] }) {
  const [on, setOn] = useState(0);
  const [ready, setReady] = useState(false);

  /* lab media arrives as a fresh array each render; key on its contents */
  const key = photos.join('\n');

  useEffect(() => {
    setOn(0);
    /* cycle only once the rest can render, or the index would land on photos
       that aren't in the page yet */
    if (!ready || photos.length < 2 || still()) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setOn((i) => (i + 1) % photos.length);
    }, 6000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  return (
    <div className="ch-layer">
      {photos.map((src, i) =>
        /* the first photo loads at once; the rest wait until it has */
        i === 0 || ready ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src + i}
            className={i === on ? 'ch-photo is-on' : 'ch-photo'}
            src={src}
            alt={i === 0 ? hero.alt : ''}
            fetchPriority={i === 0 ? 'high' : 'low'}
            decoding="async"
            onLoad={i === 0 ? () => setReady(true) : undefined}
            /* a cached first photo can finish before React listens for load */
            ref={i === 0 ? (el) => void (el?.complete && el.naturalWidth && setReady(true)) : undefined}
          />
        ) : null,
      )}
    </div>
  );
}

function Video({ src, poster }: { src: string; poster: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playable, setPlayable] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || still() || saveData()) return;
    setPlayable(true);
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) el.play().catch(() => undefined);
      else el.pause();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [src]);

  return (
    <div className="ch-layer">
      <video
        ref={ref}
        key={src}
        className="ch-video"
        src={playable ? src : undefined}
        poster={poster}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
      />
    </div>
  );
}

function Lines() {
  return (
    <div className="ch-layer ch-type" aria-hidden="true">
      <ul>
        {hero.lines.map((line, i) => (
          <li key={line} style={{ animationDelay: `${150 + i * 260}ms` }}>
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HeroBackdrop({ mode, photos, video }: Props) {
  if (mode === 'type') return <Lines />;
  if (mode === 'video' && video) return <Video src={video} poster={video === hero.video.src ? hero.video.poster : photos[0]} />;
  if (mode === 'photo') return <Sequence photos={photos.slice(0, 1)} />;
  return <Sequence photos={photos} />;
}
