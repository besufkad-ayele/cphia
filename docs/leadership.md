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

## Diagnosing missing leadership tools

The header shows the signed-in desk role. If a test captain sees the full volunteer
directory, stop using that session. Have a super admin verify the account's role in
Team. A captain placement in Operational Spaces and a Zone captain or Co-zone
captain login are both required. Use a separate leadership login for anyone who
also administers the desk. An active captain placement on a different ordinary
desk role blocks access until corrected. Super admins retain recovery access.
Sign out and back in after correcting a role. Never test by editing real registrations.

My team, Live tracking, Alerts and Courses stay visible. A lock opens a setup
message. Check the following in the approved test environment before activation.

- Live tracking requires Live Floor access and TRACKING_MODE=live. Confirm
  tracking storage and migrations 035 and 036 first. The sample desk has no
  real leadership data. Check the shift time, attendance and location consent.
  Captains see individually assigned volunteers. Supervisors see their current
  team volunteers and the captains linked to them. A captain placement with no
  corresponding roster assignment does not grant location visibility.
- Alerts requires alerts.view, ALERT_CENTER=live and a non-sample tracking
  environment. Verify migrations 033 and 034 and responder coverage first.
  The red counter shows incoming alerts awaiting acknowledgment. A dash means
  the service did not return a count. Never send test incidents to live responders.
- Courses requires Courses access. Check the course audience and assignments.
- For each unassigned volunteer, use Captain assignments & history under the
  active operational space. A supervisor can see unassigned volunteers, but
  captains cannot. Reload both sessions after changing an assignment.

Changing server environment values requires a restart. Do not enable live
services on shared data solely to test the navigation.

## Zones, proposals and postings

Zones stay in the Live Tracking store so boundaries and location checks commit together.
Only active boundaries decide Inside and Outside. Proposals, inactive zones and captain
postings never change a verdict, an escalation, attendance or a performance score.

- Admins with Manage location checks create, edit, lock, switch off and remove zones
  directly, for any active operational space, including spaces with no shift yet.
- Supervisors propose new zones, or changes to existing zones, for spaces they supervise.
  An admin approves or rejects each one.
- Zone captains propose a posting (sub-zone) inside an active zone of a space where they
  have assigned volunteers. The supervisor endorses it, then an admin approves it. Admins may
  decide at either step. A posting ends with its chosen Addis Ababa day.
- With an active posting, the captain sees "Off posting" for a volunteer whose last reading
  is inside the space but outside the posting. Nobody else sees it.
- Overlaps are warned, never blocked. A posting must sit inside its parent zone, and is
  checked again at approval. Rejections need a reason, shown to the proposer.
- Reviewers get an in-app count. Telegram and web push use the existing channels and send
  only if the person linked one and the server has TRACKING_BOT_TOKEN or the VAPID keys.
  Messages contain no names, places or coordinates.
- Rejected, withdrawn, applied and expired entries leave the live store after seven days.
  Migration 041 keeps every zone change permanently in `tracking_zone_history`. Until it is
  applied, the desk shows the working history, which is pruned with the retention period.

Tests: `node --import tsx --test tests/zones.test.ts tests/zones-live.test.ts` and, with
@electric-sql/pglite installed, `node --test tests/zone-history-db.cjs`.
