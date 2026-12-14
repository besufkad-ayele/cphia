'use client';

/* Landing lab: swaps the home page between the current design and the
 * experiment variants, and overrides fonts, palette and shapes through
 * --lab-* custom properties. Variants read them as var(--lab-x, own default),
 * so "default" means "remove the property and let the variant decide".
 *
 * Off unless in development or NEXT_PUBLIC_LANDING_LAB=1, and then only once
 * the URL has carried ?lab (it sticks for the tab; ?lab=off clears it). */

import { useSyncExternalStore } from 'react';

export const VARIANTS = [
  { key: 'current', label: '00 current', note: 'The live landing page' },
  { key: '01-origins', label: '01 origins', note: 'After ethiopia.gov.et' },
  { key: '02-soft', label: '02 soft', note: 'Agency polish, phone journey' },
  { key: '03-editorial', label: '03 editorial', note: 'Annual report, lightest' },
  { key: '04-bold', label: '04 bold', note: 'After cop32ethiopia.et' },
  { key: '05-blend', label: '05 blend', note: 'Bold hero, soft story, origins roles, current map' },
] as const;

export type VariantKey = (typeof VARIANTS)[number]['key'];

export type Face = { key: string; label: string; family: string; q?: string };

/* q is a Google Fonts css2 family fragment, loaded only when picked */
export const DISPLAY: Face[] = [
  { key: 'default', label: 'default', family: '' },
  { key: 'roboto', label: 'Roboto', family: 'var(--font-heading), Roboto, sans-serif' },
  { key: 'poppins', label: 'Poppins', family: '"Poppins", sans-serif', q: 'Poppins:wght@300;400;600;700;800' },
  { key: 'geist', label: 'Geist', family: '"Geist", sans-serif', q: 'Geist:wght@300..900' },
  { key: 'bricolage', label: 'Bricolage', family: '"Bricolage Grotesque", sans-serif', q: 'Bricolage+Grotesque:opsz,wght@12..96,300..800' },
  { key: 'space', label: 'Space Grotesk', family: '"Space Grotesk", sans-serif', q: 'Space+Grotesk:wght@300..700' },
  { key: 'archivo', label: 'Archivo Black', family: '"Archivo Black", sans-serif', q: 'Archivo+Black' },
  { key: 'fraunces', label: 'Fraunces', family: '"Fraunces", Georgia, serif', q: 'Fraunces:opsz,wght@9..144,300..900' },
  { key: 'newsreader', label: 'Newsreader', family: '"Newsreader", Georgia, serif', q: 'Newsreader:ital,opsz,wght@0,6..72,300..800;1,6..72,400' },
  { key: 'dmserif', label: 'DM Serif', family: '"DM Serif Display", Georgia, serif', q: 'DM+Serif+Display' },
  { key: 'instrument', label: 'Instrument Serif', family: '"Instrument Serif", Georgia, serif', q: 'Instrument+Serif:ital@0;1' },
];

export const BODY: Face[] = [
  { key: 'default', label: 'default', family: '' },
  { key: 'inter', label: 'Inter', family: 'var(--font-sans), Inter, sans-serif' },
  { key: 'poppins', label: 'Poppins', family: '"Poppins", sans-serif', q: 'Poppins:wght@300;400;600;700' },
  { key: 'geist', label: 'Geist', family: '"Geist", sans-serif', q: 'Geist:wght@300..900' },
  { key: 'jakarta', label: 'Plus Jakarta', family: '"Plus Jakarta Sans", sans-serif', q: 'Plus+Jakarta+Sans:wght@300..800' },
  { key: 'dmsans', label: 'DM Sans', family: '"DM Sans", sans-serif', q: 'DM+Sans:opsz,wght@9..40,300..800' },
  { key: 'sourceserif', label: 'Source Serif', family: '"Source Serif 4", Georgia, serif', q: 'Source+Serif+4:opsz,wght@8..60,300..700' },
];

type Palette = { key: string; label: string; vars: Record<string, string> };

const P = (
  key: string,
  label: string,
  [forest, forestDeep, gold, bronze, crimson, paper, ink, ink2, line]: string[],
): Palette => ({
  key,
  label,
  vars: {
    '--lab-forest': forest,
    '--lab-forest-deep': forestDeep,
    '--lab-gold': gold,
    '--lab-bronze': bronze,
    '--lab-crimson': crimson,
    '--lab-paper': paper,
    '--lab-ink': ink,
    '--lab-ink-2': ink2,
    '--lab-line': line,
  },
});

export const PALETTES: Palette[] = [
  { key: 'default', label: 'default', vars: {} },
  P('cphia', 'cphia teal', ['#186059', '#041816', '#f5c518', '#8a6d2f', '#b4342b', '#fbfaf6', '#10201d', '#41524e', '#e2e4dc']),
  P('logo', 'cphia logo', ['#2e8b46', '#0f2a17', '#b49f64', '#6b5a33', '#a3292b', '#faf8f2', '#1d211c', '#4d524b', '#e5e1d4']),
  P('origins', 'ethiopia.gov.et', ['#163f27', '#0c2617', '#f7bc52', '#6b3e1e', '#9c2123', '#fcfaf4', '#16231b', '#3f4a43', '#e4dfd2']),
  P('cop32', 'cop32', ['#095717', '#063d10', '#fbbf24', '#625245', '#9c2123', '#fdf8f1', '#291f18', '#625245', '#dbcbb9']),
  P('africacdc', 'africa cdc', ['#1a5e3a', '#0b2217', '#c8a24a', '#7b4a22', '#9b1b30', '#ffffff', '#151a17', '#454c48', '#e3e5e0']),
];

export const RADIUS_BTN = [
  { key: 'default', label: 'default', v: '' },
  { key: 'square', label: 'square', v: '0px' },
  { key: 'soft', label: 'soft', v: '10px' },
  { key: 'pill', label: 'pill', v: '999px' },
];

export const RADIUS_CARD = [
  { key: 'default', label: 'default', v: '' },
  { key: 'sharp', label: 'sharp', v: '0px' },
  { key: 'mid', label: '12', v: '12px' },
  { key: 'round', label: '24', v: '24px' },
];

export const MOTION = [
  { key: 'on', label: 'on' },
  { key: 'off', label: 'off' },
];

export const FRAMES = [
  { key: 'full', label: 'full', w: 0 },
  { key: 'phone', label: 'phone 390', w: 390 },
  { key: 'small', label: '360', w: 360 },
  { key: 'tablet', label: 'tablet 820', w: 820 },
];

/* hero treatments for the current landing; "default" uses copy.ts */
export const HEROES = [
  { key: 'default', label: 'default' },
  { key: 'photo', label: 'photo' },
  { key: 'sequence', label: 'sequence' },
  { key: 'type', label: 'type' },
  { key: 'video', label: 'video' },
];

export type LabState = {
  variant: VariantKey;
  display: string;
  body: string;
  palette: string;
  btn: string;
  card: string;
  motion: string;
  frame: string;
  hero: string;
  /* one media item per line: "image <url>" or "video <url>" */
  media: string;
};

export const DEFAULTS: LabState = {
  variant: 'current',
  display: 'default',
  body: 'default',
  palette: 'default',
  btn: 'default',
  card: 'default',
  motion: 'on',
  frame: 'full',
  hero: 'default',
  media: '',
};

export const KEY = 'cphia-landing-lab';
const ON = 'cphia-landing-lab:on';
const CHANGE = 'cphia-landing-lab:change';

export function labEnabled() {
  if (process.env.NODE_ENV !== 'development' && process.env.NEXT_PUBLIC_LANDING_LAB !== '1') return false;
  const q = new URLSearchParams(window.location.search).get('lab');
  try {
    if (q === 'off') {
      sessionStorage.removeItem(ON);
      return false;
    }
    if (q !== null) {
      sessionStorage.setItem(ON, '1');
      return true;
    }
    return sessionStorage.getItem(ON) === '1';
  } catch {
    /* private browsing: fall back to the query string alone */
    return q !== null && q !== 'off';
  }
}

let cache: { raw: string | null; state: LabState } = { raw: null, state: DEFAULTS };

function read(): LabState {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw !== cache.raw) {
    try {
      const saved = { ...DEFAULTS, ...JSON.parse(raw || '{}') };
      /* files picked in the panel are blob: URLs that die with the page */
      saved.media = String(saved.media || '')
        .split('\n')
        .filter((line: string) => !line.includes('blob:'))
        .join('\n');
      cache = { raw, state: saved };
    } catch {
      cache = { raw, state: DEFAULTS };
    }
  }
  return cache.state;
}

export function write(patch: Partial<LabState>) {
  const next = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(onChange: () => void) {
  /* storage fires in other documents, which is how a framed copy follows */
  const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
  window.addEventListener(CHANGE, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

const subscribeNever = () => () => {};

/** Lab state, or null when the lab is off. Server render is always null. */
export function useLab(): LabState | null {
  const enabled = useSyncExternalStore(subscribeNever, labEnabled, () => false);
  const state = useSyncExternalStore(subscribe, read, () => DEFAULTS);
  return enabled ? state : null;
}

function loadFont(id: string, q?: string) {
  if (!q || document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${q}&display=swap`;
  document.head.appendChild(link);
}

const ALL_VARS = ['--lab-display', '--lab-body', '--lab-radius-btn', '--lab-radius-card', ...Object.keys(PALETTES[1].vars)];

export function apply(s: LabState | null) {
  const root = document.documentElement;
  ALL_VARS.forEach((k) => root.style.removeProperty(k));
  delete root.dataset.motion;
  if (!s) return;

  const d = DISPLAY.find((f) => f.key === s.display);
  if (d?.family) {
    root.style.setProperty('--lab-display', d.family);
    loadFont(`lab-d-${d.key}`, d.q);
  }
  const b = BODY.find((f) => f.key === s.body);
  if (b?.family) {
    root.style.setProperty('--lab-body', b.family);
    loadFont(`lab-b-${b.key}`, b.q);
  }
  Object.entries(PALETTES.find((p) => p.key === s.palette)?.vars ?? {}).forEach(([k, v]) => root.style.setProperty(k, v));
  const rb = RADIUS_BTN.find((r) => r.key === s.btn)?.v;
  if (rb) root.style.setProperty('--lab-radius-btn', rb);
  const rc = RADIUS_CARD.find((r) => r.key === s.card)?.v;
  if (rc) root.style.setProperty('--lab-radius-card', rc);
  if (s.motion === 'off') root.dataset.motion = 'off';
}

export type LabMedia = { images: string[]; videos: string[] };

/* "image <url>" / "video <url>" lines, or bare URLs typed by extension */
export function parseMedia(text: string | undefined): LabMedia {
  const images: string[] = [];
  const videos: string[] = [];
  for (const raw of (text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const [kind, ...rest] = line.split(/\s+/);
    const url = rest.length ? rest.join(' ') : kind;
    const isVideo = kind === 'video' || (kind !== 'image' && /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url));
    (isVideo ? videos : images).push(url);
  }
  return { images, videos };
}
