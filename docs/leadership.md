# Leadership portal

Use the shared desk sign-in at `/admin/login`. Accounts with role keys
`zone_captain`, `co_zone_captain`, `supervisor` and `co_supervisor` open
`/leadership`. Broad admin APIs, candidate searches and exports deny these
roles even if an account was given extra module permissions.

## Rollout

Apply `037_leadership.sql` after the existing operational, cohort and leadership
migrations in an approved environment before deploying the app. The view and
RPCs require the server service role. No existing captain inherits a whole
team. Configure assignments before using the new desk at an event.

1. In Operational Spaces, open an active space and set its supervisor and optional co-supervisor. Use accounts with matching desk roles.
2. Add captains under the space's leadership controls. Under Roster, open **Captain assignments & history**. Select volunteers, choose their captain and apply. Editors need `teams.edit`.
3. For temporary cover, choose a different captain and an end time in the browser's local time zone. Leaving the date empty makes a permanent transfer and cancels any cover. Removing an assignment clears both. Removing a captain from a space revokes that placement.
4. Verify each account with a separate browser session. Check two captains in the same space, a supervisor from a different space and a leader without assignments. Repeat after a transfer without signing out.

Supervisors oversee approved roster members in their assigned spaces, including those without captains. Archived spaces, closed events, events past the end date in Addis Ababa and withdrawn or declined memberships are excluded. The server reads current permissions and assignments on each request. The roster refreshes on focus and every 30 seconds while visible.

The desk requires `teams.view`. Attendance uses `attendance.view` and `attendance.mark`. Only supervisors with `attendance.submit` can submit an open team sheet for review. Submission marks remaining eligible members absent. Only admins can verify or reopen it.

Courses, alerts and location tools require their respective permissions and configured services. Grant `alerts.view` explicitly where appropriate. Safeguarding remains a separate designated responsibility. Sample tracking data stays outside the leadership desk.

## Local checks

With tsx and @electric-sql/pglite installed in the test environment, run
`node --import tsx --test tests/leadership-api.test.ts tests/leadership-db.cjs`.
The tests use a fictional transport and an isolated PostgreSQL database.
