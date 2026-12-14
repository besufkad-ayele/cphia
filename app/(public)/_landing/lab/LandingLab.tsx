'use client';

/* The floating lab panel, after the portfolio's ThemeLab. In a phone/tablet
 * frame the page is an iframe of itself; that copy renders no panel and
 * follows this one through the storage event (see useLab). */

import { useEffect, useState } from 'react';
import {
  BODY,
  DEFAULTS,
  DISPLAY,
  FRAMES,
  HEROES,
  MOTION,
  PALETTES,
  RADIUS_BTN,
  RADIUS_CARD,
  VARIANTS,
  write,
  type LabState,
  type VariantKey,
} from './lab';
import './lab.css';

const OPEN_KEY = 'cphia-landing-lab-open';

type Opt = { key: string; label: string; note?: string };

function Row({ k, opts, value, onPick }: { k: string; opts: readonly Opt[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="lab-row">
      <span className="lab-k">{k}</span>
      <div className="lab-opts">
        {opts.map((o) => (
          <button key={o.key} type="button" title={o.note} className={o.key === value ? 'is-on' : ''} onClick={() => onPick(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* Plug in your own photos or video: paste URLs, or pick files (they stay in
   this browser for the session and are never uploaded). */
function MediaBox({ value }: { value: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const lines = [...files].map((f) => `${f.type.startsWith('video') ? 'video' : 'image'} ${URL.createObjectURL(f)}`);
    write({ media: [value, ...lines].filter(Boolean).join('\n') });
  };

  return (
    <div className="lab-row">
      <label className="lab-k" htmlFor="lab-media">
        hero media · one per line: an image or video URL
      </label>
      <textarea
        id="lab-media"
        className="lab-media"
        rows={3}
        spellCheck={false}
        placeholder={'/landing/addis-ababa.jpg\nhttps://…/clip.mp4'}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== value && write({ media: draft })}
      />
      <div className="lab-note">
        <label className="lab-file">
          add files
          <input type="file" accept="image/*,video/*" multiple onChange={(e) => addFiles(e.target.files)} />
        </label>
        <button type="button" onClick={() => write({ media: '' })}>
          clear
        </button>
        <span>empty uses copy.ts</span>
      </div>
    </div>
  );
}

export function LandingLab({ state }: { state: LabState }) {
  const [framed, setFramed] = useState(true);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    setFramed(window.self !== window.top);
    try {
      setOpen(localStorage.getItem(OPEN_KEY) !== '0');
    } catch {}
  }, []);

  const toggle = () =>
    setOpen((v) => {
      try {
        localStorage.setItem(OPEN_KEY, v ? '0' : '1');
      } catch {}
      return !v;
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === '\\' && !t?.closest('input, textarea, [contenteditable]')) toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (framed) return null;

  const frame = FRAMES.find((f) => f.key === state.frame) ?? FRAMES[0];
  const variant = VARIANTS.find((v) => v.key === state.variant) ?? VARIANTS[0];

  return (
    <>
      {frame.w > 0 && (
        <div className="lab-stage">
          <iframe key={frame.key} src="/" style={{ width: frame.w }} title={`${variant.label} at ${frame.w}px`} />
        </div>
      )}

      <div className={`lab${open ? '' : ' is-min'}`}>
        <button type="button" className="lab-head" onClick={toggle}>
          <span>landing lab · {variant.label}</span>
          <span className="lab-x">{open ? '–' : '+'}</span>
        </button>

        {open && (
          <div className="lab-body">
            <Row k="variant" opts={VARIANTS} value={state.variant} onPick={(v) => write({ variant: v as VariantKey })} />
            <Row k="display" opts={DISPLAY} value={state.display} onPick={(display) => write({ display })} />
            <Row k="body" opts={BODY} value={state.body} onPick={(body) => write({ body })} />
            <Row k="palette" opts={PALETTES} value={state.palette} onPick={(palette) => write({ palette })} />
            <Row k="buttons" opts={RADIUS_BTN} value={state.btn} onPick={(btn) => write({ btn })} />
            <Row k="cards" opts={RADIUS_CARD} value={state.card} onPick={(card) => write({ card })} />
            <Row k="motion" opts={MOTION} value={state.motion} onPick={(motion) => write({ motion })} />
            <Row k="frame" opts={FRAMES} value={state.frame} onPick={(f) => write({ frame: f })} />
            {state.variant === 'current' ? (
              <>
                <Row k="hero" opts={HEROES} value={state.hero} onPick={(hero) => write({ hero })} />
                <MediaBox value={state.media} />
              </>
            ) : null}
            <div className="lab-note">
              <button type="button" onClick={() => write(DEFAULTS)}>
                reset
              </button>
              <span>\ to hide · ?lab=off to leave</span>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
