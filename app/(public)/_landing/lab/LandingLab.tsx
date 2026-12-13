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
