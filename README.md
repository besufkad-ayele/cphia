# CPHIA Facility Volunteer Training Registration System

This repository contains the monorepo for the public volunteer registration site and the admin portal for managing registrations and approvals.

## Stack

- Next.js 16 monorepo with apps under `apps/`
- Shared constants and validation schemas under `packages/shared`
- Supabase Postgres for data persistence and unique enforcement
- Route handlers in the web app for all server-side registration logic
- Zod validation before any insertion is attempted

1. Install dependencies:
   `pnpm install`
2. Copy `.env.example` to `.env.local` and fill in the required values.
3. Use Node.js 22.12 or newer, then start the app from the repository root:
   `pnpm dev`

The public site and admin console are routes in the same Next.js app. The root
package does not define separate `dev:web` or `dev:admin` scripts. The dev
script uses webpack because the current Tailwind toolchain fails to load
`magic-string` under Turbopack. The Node version requirement is needed because
the Tailwind toolchain depends on loading this ESM-only package from CommonJS.

## Required environment variables

See `.env.example` for the baseline settings.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPER_ADMIN_EMAIL`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `FINGERPRINT_STRICT`

## Database and schema notes

The SQL migration at `supabase/migrations/001_initial_schema.sql` creates the core tables, indexes, sequence, and `register_volunteer` RPC function. It enforces required uniqueness on FAN, email, phone, device token and idempotency key in Postgres so the database remains the source of truth.

Apply the migrations in `supabase/migrations/` to the configured Supabase
project before using the app. Lost & Found requires migrations
`029_lost_and_found.sql` and `030_lost_found_handover_tracking.sql`. Configure
one dedicated Lost & Found team per event from the admin Teams area. Approved
volunteers use their portal to record found items (including photos), record
participant-reported lost items, and search active found reports while
assisting participants. Search results, descriptions, locations, and photos
are limited to authenticated volunteers in the same event. Every report gets
a searchable reference ID. Authorized Lost & Found admins manage reports and
record permanent handover entries with the recipient's badge / participant ID
and the responsible admin; do not record badge scans or unnecessary personal
details. Report viewing and handover management use the `lost_found.view` and
`lost_found.manage` capabilities. Admin accounts that only submit reports can
be granted `lost_found.report`.

## Device and duplicate enforcement

The device lock is a convenience barrier and an extra server-side check. A second attempt from the same device is blocked by the `DUPLICATE_DEVICE` path. The real per-person guarantee is the FAN, email and phone uniqueness in Postgres. Fingerprint matching is stored as a soft review flag and can be made strict by setting `FINGERPRINT_STRICT=true`.

## Known limits

- A device token cannot stop someone using a different browser, a private window, or after clearing all site storage.
- The per-person guarantee is the unique FAN number, phone and email.
- The device lock and fingerprint signal are advisory guardrails for review and one-device compliance.

## Event-day sizing

For 300+ concurrent submissions, use a Supabase plan sized to accommodate the write burst and monitor connections, CPU and transaction duration. The database write is one RPC call, but a full registration journey makes about 22 requests to Supabase (open check, upload links, uploads, register, status), so keep the Vercel functions in the same region as Supabase.

## Load testing

Tested on 14 December 2026 with k6, against a throwaway Supabase project on the same plan as production (Free, Nano, Frankfurt). Each virtual volunteer opens the page, uploads three photos, registers and checks their status.

| App hosted on | New volunteers | Completed | Failed requests | Registration time (median / p95) |
|---|---|---|---|---|
| Vercel, Frankfurt | 1 per second | 119, none dropped | 0% | 0.55s / 0.99s |
| Vercel, Frankfurt | 2 per second | 255 | 3.3% | 0.53s / 1.4s |
| Vercel, Frankfurt | 5 per second | 292 | 3.8% | 1.75s / 8.3s |
| Laptop in Addis | 1 per second | 101 | 0% | 18.4s / 28.6s |

The database never got busy: the core registration query averaged 3.7ms.

**Limits of the test**
- Load came from one office connection in Addis, which gave out first at 2 and 5 per second (the failures were connection timeouts, not server errors), so the real ceiling is unknown.
- Photos were 46 KB (the app sends up to 350 KB), email and Turnstile were off, and the database was nearly empty.
- No mobile networks, retries or abandoned forms were simulated.
- The laptop row is slow because every request crossed from Addis to Frankfurt; keep the app hosted next to Supabase.

The full report and the k6 journey script (`docs/load-test-2026-12-14.md`, `k6/journey.js`) are on the `test/backend-pressure` branch. `k6/register-load-test.js` here is older and does not send valid registrations.

## Security and privacy

- Do not log FAN numbers, phone numbers, national IDs or photo metadata.
- Keep all secrets in environment variables only.
- The public app never talks directly to Supabase tables.
- All registration logic runs through the server-side route handler and the Supabase service role.

## Deliverables progress

Stage 1 completed: Supabase schema, unique constraints, and the initial `/api/register` validation route are in place.

Remaining stages:

1. Public form with 3 steps, draft persistence, i18n and golden loading state
2. Admin portal and Excel export
3. Final load test and bug fixes
