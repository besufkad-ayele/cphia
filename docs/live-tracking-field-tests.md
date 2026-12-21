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

Readings need migrations 050 and 051 (row-level saves, per-row locks, team-scoped screens and
per-team live updates). Without them the app falls back to the original whole-event save,
which refused most readings above a few hundred volunteers.

On one laptop the simulated phones, the app and the database share the same processor, so
beyond a few thousand volunteers the laptop itself becomes the limit. Measured on a
2-processor Postgres server with 10,000 volunteers saving as fast as possible: about 1,000
readings a second, none failed or lost (a realistic 10,000 needs about 150 a second).

The laptop runs the database and the app together, so absolute times are only a guide.
What matters is the trend between 300, 650 and 1000, and whether failures appear.

## AICC walk test (real phones, no code)

Goal: measure real GPS accuracy inside and around AICC with the final zones, then set each
zone's size and Indoor allowance from evidence, not guesses.

### Before the day (decide and prepare)

- [ ] HTTPS address for the phones (browsers only share GPS over HTTPS). Not decided yet:
      a staging server with test accounts, or a temporary tunnel to the local test app that
      is stopped right after the walk. Use test accounts and test data only.
- [ ] Final zones drawn as an admin: each hall, each entrance, outdoor areas. Indoor
      allowance 0 for now; the walk decides it.
- [ ] Permission from AICC to walk the halls; a time when the venue is quiet.
- [ ] Five phones: at least two iPhones and two Android, charged, latest browser.
      On iPhone add CPHIA to the Home Screen first (needed for reminders).
- [ ] Each phone signed in as a different test volunteer, on a shift running that day,
      location allowed, live sharing on. Screen kept awake.
- [ ] One laptop with the admin desk open on the map, to read verdicts and accuracy.
- [ ] Printed copy of the record sheet below; a pen; a watch.

### The walk (about 45 minutes)

1. Pick 12–15 spots and mark them on a floor plan:
   - centre of each main hall, and 2 m from a wall of each hall;
   - each entrance (inside the doors and just outside);
   - outdoor areas that belong to a zone;
   - 3 spots outside every zone: 20 m, 50 m and 100 m from a boundary.
2. At each spot all phones stand together for 2 minutes, screens on, not in pockets.
3. Read on the admin desk, for each phone: verdict (Inside / Outside / Uncertain) and the
   accuracy in metres from the person's details. Write both on the sheet.
4. Note anything unusual: a phone that stopped sending, a verdict that changed, a phone
   that showed a different zone.

### Record sheet

| Spot | Truly inside? (zone) | Phone | iPhone / Android | Verdict | Accuracy (m) | Notes |
|---|---|---|---|---|---|---|
| Hall A centre | Yes (Hall A) | 1 | iPhone |  |  |  |
| Hall A centre | Yes (Hall A) | 2 | Android |  |  |  |
| … | … | … | … |  |  |  |

### Decide from the results

- **Indoor allowance:** for each hall, look at the readings that were truly inside but
  showed Outside or a large accuracy. Set the hall's Indoor allowance to about the
  typical error seen there (often 30–60 m), at most 150 m.
- **Accuracy limit:** if phones are often above 100 m indoors, raise Settings › accuracy only
  if everyone agrees weaker readings are acceptable; otherwise use the indoor allowance.
- **Zone shape:** zones that miss walkways or overlap a lot: redraw them.
- **Outside spots:** readings 50 m and 100 m out must show Outside. If they show Inside or
  Uncertain, the allowance or zone is too generous.
- Keep the filled-in sheet with the date. Repeat once with the final zones before the event.
