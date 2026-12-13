# Landing lab variants

The home page (`app/(public)/page.tsx`) renders the current landing (`_landing/current.tsx`) unless the landing lab picks a variant. The lab is dev only: open `/?lab`. Each variant is one folder under `_landing/variants/<key>/`:

- `index.tsx`: `'use client'`, default export, no props.
- `styles.css`: imported by `index.tsx`, scoped under the variant's root class.

## Where variants come from

Each variant adapts one design from the u-report lab (`~/work/u-report/site/src/app/<key>/Experiment.tsx` + `styles.css`). Those were built for a made-up "U-Report Volunteers" platform. Here, the same design language carries the **real CPHIA 2026 volunteer content**.

## Content: use what the current page says, nothing invented

Import from `../../content`:

- `event`: name, edition, theme, hosts, dates, venue, city, heroImage
- `highlights`: date, venue and city, each with a lucide icon
- `reasons`: the 4 "why volunteer" items with icons
- `roles`: the 5 volunteer roles with icons
- `eligibility`: 4 strings
- `stats`: delegates, countries, sessions, volunteer team
- `useLandingActions()` returns `{ registrationOpen, goToRegister, goToStatus }`

Rules:

- **Every primary CTA calls `goToRegister`**, e.g. "Apply to volunteer", "Register". Every "check status" link calls `goToStatus`.
- **When `registrationOpen` is false**, hide or replace the register CTAs the way the current page does: say registration is closed and point to status. Show it in the hero and the final CTA.
- **Don't invent facts.** No fake volunteer quotes, region maps of Ethiopia with made-up openings, live tickers, or opportunity filters with invented data. Where the source design had a section like that, rebuild it from real content:
  - the 5 roles become the expanding strips, cause cards, or filterable list
  - eligibility becomes the checklist
  - the stats become the count-ups or stat tiles
  - "how it works" uses the real flow: register on this device (one person, one device), get your registration ID, check your status, then serve 21–27 Nov in Addis
  - the theme, hosts and venue fill the editorial or "about" slot

  You may rewrite sentences for the design's voice, but keep every fact as given.
- Typed-word heroes can rotate through real things, e.g. "Volunteer at **CPHIA 2026**", "for **Africa's health security**", or the role names.
- Copy must read human: no em dashes, no "seamless", "unlock", "empower", "dive into".

## Brand

- Logo: `import { CphiaLogo } from '@/components/brand/cphia-logo'`. Use `variant="full"` (the colour wordmark, for light backgrounds) or `variant="mark"` (the round Africa mark). On dark backgrounds, use the mark or put the full logo on a light plate. Don't use the Ethiopia mark from the u-report lab.
- Photos: `event.heroImage` (`/hero.jpg`, the AICC with crowds) is the only real photo. Use it for the hero, and use colour fields, type and icon-led blocks elsewhere. Don't pull in photos from the u-report lab.
- Default palette is CPHIA, not ethiopia.gov.et green:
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
