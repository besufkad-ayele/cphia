# Live tracking: load test and AICC walk test

Both tests use the local test database from `scripts/testdb`, never shared or live data.

## Load test (up to 10,000 volunteers)

1. Start the test database (Docker Desktop running): `bash scripts/testdb/cphia-testdb.sh status`.
   If it is not running: `cd ~/cphia-testdb && supabase start`.
2. Apply new migrations and add the load volunteers:
   `bash scripts/testdb/cphia-testdb.sh migrate` then `bash scripts/testdb/cphia-testdb.sh load-seed 650`.
3. Stop any other app on port 3003, then start the app built like production:
   `bash scripts/testdb/cphia-testdb.sh prod` (leave it running).
4. In a second terminal, from the project folder:
   `node scripts/load-test/load-test.mjs --volunteers 650 --minutes 10`
   By default a quarter of the volunteers walk around (a reading every 30 s) and the rest
   stand at their post (every 120 s). `--moving 1` makes everyone walk: the worst case.
   For larger runs seed more first, e.g. `load-seed 3000` then `--volunteers 3000`.
   Add `--leads` to also keep the supervisor, both captains and the super admin desks open
   (it asks for the test password and does not show it).
5. Read the final summary. Healthy targets on a laptop: `share` ok above 99%, p95 under
   1500 ms, no `network` codes. Repeat with `--volunteers 300` and `--volunteers 1000` to see
   where it bends. Remove the load data afterwards: `bash scripts/testdb/cphia-testdb.sh load-clean`.

Codes: `429` a reading came faster than every 10 s, `409` a reading arrived too late or
twice, `503` the store stayed busy after its retries or the database was unavailable,
`network` the app did not answer.

Readings need migrations 043 and 044 (row-level saves, per-row locks, team-scoped screens and
per-team live updates). Without them the app falls back to the original whole-event save,
which refused most readings above a few hundred volunteers.

On one laptop the simulated phones, the app and the database share the same processor, so
beyond a few thousand volunteers the laptop itself becomes the limit. Measured on a
2-processor Postgres server with 10,000 volunteers saving as fast as possible: about 1,000
readings a second, none failed or lost (a realistic 10,000 needs about 150 a second).

The laptop runs the database and the app together, so absolute times are only a guide.
What matters is the trend between 300, 650 and 1000, and whether failures appear.

## AICC walk test (real phones, no code)

Goal: measure real GPS accuracy inside and around AICC, then set zone sizes and indoor
allowances from evidence.

Setup
- Phone GPS needs HTTPS. Use the agreed staging environment with test accounts, or a
  temporary HTTPS tunnel to the local test app, stopped right after the test.
- Five phones (mix iPhone and Android), each signed in as a test volunteer, location allowed,
  screen awake, sharing on.
- Draw the real zones first (halls, entrances, outdoor areas) as an admin.

Walk (about 30 minutes)
- Pick 10–15 spots: inside each main hall (centre and walls), each entrance, outdoor areas,
  and 20–50 m outside the boundary. Stand 2 minutes at each spot.
- For each spot note: spot name, inside or outside (truth), each phone's verdict and the
  accuracy shown on the desk (person details).

Decide
- Halls where phones that are truly inside show Outside or large accuracy: set that zone's
  Indoor allowance to about the typical error seen (for example 30–60 m).
- If accuracy is often above 100 m indoors, raise Settings › accuracy only after agreeing
  that weaker readings are acceptable.
- Zones that overlap a lot or miss walkways: redraw them.
- Keep the notes with the test date; repeat before the event with the final zones.
