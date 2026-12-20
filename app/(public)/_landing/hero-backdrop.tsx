'use client';

/* The hero's photo sequence: one photo loads eagerly, the rest after it, and
   they crossfade every six seconds (never with reduced motion). */

import { useEffect, useState } from 'react';
import { hero } from './copy';

function still() {
  return (
    document.documentElement.dataset.motion === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function HeroBackdrop({ alt }: { alt: string }) {
  const { photos } = hero;
  const [on, setOn] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    /* cycle only once the rest can render, or the index would land on photos
       that aren't in the page yet */
    if (!ready || photos.length < 2 || still()) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setOn((i) => (i + 1) % photos.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [ready, photos.length]);

  return (
    <div className="ch-layer">
      {photos.map((src, i) =>
        /* the first photo loads at once; the rest wait until it has */
        i === 0 || ready ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            className={i === on ? 'ch-photo is-on' : 'ch-photo'}
            src={src}
            alt={i === 0 ? alt : ''}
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
