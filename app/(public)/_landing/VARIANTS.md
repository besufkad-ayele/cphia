# Landing lab variants

The home page (`app/(public)/page.tsx`) renders the current landing (`_landing/current.tsx`) unless the landing lab picks a variant. The lab is dev only: open `/?lab`. Each variant is one folder under `_landing/variants/<key>/`:

- `index.tsx`: `'use client'`, default export, no props.
- `styles.css`: imported by `index.tsx`, scoped under the variant's root class.

## Where variants come from

Each variant adapts one design from the u-report lab (`~/work/u-report/site/src/app/<key>/Experiment.tsx` + `styles.css`). The page is about **volunteering with U-Report in general**. CPHIA 2026 is one item in U-Report's recent work, not the subject of the page.

## Content: use copy.ts, nothing invented

The words come from `../../copy`:

- `platform`: name, tagline, intro, heroImage, heroAlt
- `uReport`: about, reporters, countries, sms, telegram
- `recentWork`: events U-Reporters volunteered at (short, name, when, where, fact, image, imageAlt). Render it as a list that copes with 1 to 6+ items. Add a confirmed event here, never in a page.
- `highlights`, `reasons`, `roles`, `eligibility`, `stats`: general, each with lucide icons where it applies

The actions come from `../../content`: `useLandingActions()` returns `{ registrationOpen, registrationKnown, goToRegister, goToStatus }`.

Rules:

- **Every primary CTA calls `goToRegister`**, e.g. "Apply to volunteer", "Register". Every "check status" link calls `goToStatus`.
- **Until `registrationKnown` is true**, CTA slots keep their space but stay invisible. When `registrationOpen` is false, say registration is closed and point to status, in the hero and the final CTA.
- **Don't invent facts.** No fake volunteer quotes, volunteer counts per event, region maps with made-up openings, or tickers with invented data. Rebuild those sections from real content:
  - the 5 roles become the expanding strips, cause cards, or filterable list
  - eligibility becomes the checklist
  - the stats become the count-ups or stat tiles
  - "how it works" uses the real flow: register once on this device, get a registration ID and check your status, get placed in a cohort, team and shifts, then check in on the day and have your hours logged

  You may rewrite sentences for the design's voice, but keep every fact as given.
- Typed-word heroes rotate through general things: Ethiopia, Addis Ababa, the next summit, your community.
- Copy must read human: no em dashes, no "seamless", "unlock", "empower", "dive into".

## Brand

- **Logo:** `import { LandingLogo } from '../../LandingLogo'`. It's a placeholder: the Ethiopia national brand mark from ethiopia.gov.et, paired with `platform.name` in text. Use `variant="mark"` on dark backgrounds, `"full"` or `"mark"` on light ones. Swap the files in `public/landing` when the real logo is decided.
- **Photos** live in `public/landing` (Addis skyline, seedling, urban corridor and others, all placeholders from ethiopia.gov.et), plus `/hero.jpg` for CPHIA. Use `platform.heroImage` for the hero and each `recentWork.image` for its item. No photos of identifiable public figures.
- Default palette stays the app's teal and gold (the lab can swap it):
  - brand teal `#186059`
  - deep `#041816`
  - gold `#f5c518`
  - logo gold `#b49f64`
  - logo green `#2e8b46`
- Fonts: the app loads Inter (`var(--font-sans)`) and Roboto (`var(--font-heading)`) through next/font. A variant may load its own Google Font with `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?..." precedence="default" />`.

## Scoping (Tailwind 4 + shadcn globals are on the page)

- Root element `<div className="v-NN">`, all selectors prefixed `.v-NN `, keyframes prefixed `vNN-`. The root sets its own background, colour, font and `min-height: 100dvh`.
- Use plain CSS in `styles.css`, not Tailwind classes, so the design ports 1:1 and stays scoped.
- Tailwind's preflight resets margins, list styles and image display. Set what you rely on explicitly.

## Lab tokens

Define the variant's variables on `.v-NN` as `var(--lab-x, default)`:

| lab var | role |
|---|---|
| `--lab-display` | headings font |
| `--lab-body` | body font |
| `--lab-forest` | main brand colour (teal) |
| `--lab-forest-deep` | darkest (hero/footer bg) |
| `--lab-gold` | accent |
| `--lab-bronze`, `--lab-crimson` | secondary accents |
| `--lab-paper` | light page bg |
| `--lab-ink`, `--lab-ink-2` | text |
| `--lab-line` | hairlines |
| `--lab-radius-btn` | buttons |
| `--lab-radius-card` | cards / panels / image plates |

Tints use `color-mix(in srgb, var(--forest) 12%, transparent)` so they follow the palette.

## Motion

- `html[data-motion="off"]` (set by the lab) and `prefers-reduced-motion` both mean "show the final state". CSS animations are zeroed globally when the lab sets it.
- JS-driven motion must check `document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches`.
- Clean up every listener, timer, observer and rAF in effect returns. StrictMode double-runs effects in dev.

## Layering

The lab panel is fixed bottom-left at z-index 10000, and the frame preview is at 9999. Keep fixed/sticky elements at z-index 100 or below. The app's `BrandTransitionGate` overlay must still cover the variant when it fires.

## Mobile

Most applicants open this on an Android phone. Check the layout holds at 360px: no horizontal scroll, and nothing wider than the screen. A `margin: 0 auto` block inside a column flexbox needs `width: 100%`, or it shrinks to fit its content and overflows.

## Done means

- `pnpm exec tsc --noEmit` shows no errors from your folder.
- No em dash (U+2014) in your files.
- You only touched `_landing/variants/<key>/`.
- You didn't run `next dev`/`next build`, and didn't install packages. Use only `lucide-react` and what is already in package.json.
