# Live floor and location verification

Open **Live floor → Map** at `/admin/floor?tab=map`. The other links use `?tab=checks`, `?tab=history` and `?tab=settings`.

## Local rehearsal

Use Node 24 with pnpm 10. Set `TRACKING_MODE=sample` in the development checkout's ignored .env.local. Restart the development server if changing modes. A signed admin session with floor access is required. The rest of the app still uses its existing Supabase connection, including desk sign-in, Overview, attendance and the normal volunteer check-in. **Only the tracking simulation is isolated.** Use the sample Map and Location checks tabs to rehearse.

1. Select a sample marker or name. Compare the capture timestamp and accuracy with the request status. An overdue person's marker can reflect an older reading.
2. Choose Request update and then Simulate response. The simulator generates a fictional position and ignores device coordinates. It never sends push or Telegram messages.
3. Filter to a team, draw a circle or polygon, and save it. The change applies on the next reading. Several zones may belong to a team. These calculations use a local approximation for venue-sized boundaries.
4. Open Location checks to inspect deadlines and History to record a review or export the compliance workbook. An admin can independently update attendance through the existing attendance workflow after reviewing evidence. A location outcome never performs that edit.
5. Run `npm run test:tracking` and `npm run type-check`. The tests use temporary databases and synthetic inputs, including a separate process with mocked network calls.

The simulation centers on the [AICC directions pin](https://maps.app.goo.gl/UfgqyXsRJkuL7hHD7). Team boundaries are illustrative. The Demo control pauses fictional movement without changing any stored fix or deadline. Select a person to follow, drag to stop following, or press AICC to recenter.

The simulation seeds eight entries with staggered times. Deadlines evolve with the clock. A new roster is seeded on the next request after the simulated shift expires. The database is .tracking/sample.sqlite. Deleting its contents would discard local settings, reviews, and history.

## Timing and access

The default interval is 120 minutes from shift start in Africa/Addis_Ababa. Initial checks begin on deployment. Reminders at 5 and 10 minutes precede a missed flag at 20 minutes and escalation at 30. Checks that have already been issued retain their deadlines. A manual check spanning a scheduled boundary keeps its deadline. A late response is recorded separately from a missed deadline in the workbook. Uncertain readings require a retry. Breaks pause requests. Checkout and shift end remove the person from the active map.

The map receives server-sent change signals and fetches current locations through the authenticated API. A 15-second refresh remains for deadlines and fallback. The map shows only actual reported positions in live mode. Foreground sharing is optional, requests a fresh reading about every 10 seconds while visible and does not complete an explicit request. A volunteer can request an in-person check. An offline manual reading can retry in memory for up to five minutes while the page stays open. Closing or reloading loses the pending reading. Foreground points replace the previous foreground point. History and exports omit coordinates. The default retention period is 30 days, pruned during tracking work. Withdrawal hides the active fix and stops sharing. It does not erase the earlier record before retention expires.

In live mode, assigned captains can see their volunteers and supervisors can also see their captains. Ordinary desk roles need explicit floor.locations. Additional permissions are floor.request, floor.zones (settings, boundary changes, duty exceptions and reviews), and floor.locationExport. These do not come with the bare floor module. Current role and device status are rechecked. In-app escalations appear to eligible leads and desk staff. Access and action records are stored under the audit entry type.

## Before a real pilot

Live mode is not enabled by the sample setup. Use an isolated staging Supabase project and consenting test personnel for a device pilot. Test the entire login, permission, notification and shift cycle before using real data.

- The roster uses Supabase team shifts with active teams, active assigned leadership and approved members marked present or late. The application reads the existing team, session and attendance schema. Teamless shifts use the previous attendance flow. Apply and verify the project's migrations in staging, including device sessions and operational leadership. A legacy schema without session_version requires a version-zero cookie and an active device.
- Apply `supabase/migrations/035_live_tracking.sql` in staging before enabling live tracking. Verify both RPCs with a server-only service role. Keep service credentials out of browser code. Use a separate staging URL and key. Never import sample records. If another deployment already has a live SQLite file, stop writes and arrange a separate validated transfer before switching. Migration 035 creates empty storage and does not copy local files.
- Run an always-on Node 24 scheduler with HTTPS. Database persistence is shared. Keep one scheduler during the pilot. Every 30 seconds it refreshes shifts, prunes expired records and processes reminders. Downtime can delay cleanup and reminders. Monitor failed requests and test the expected number of simultaneous GPS submissions, map clients and full history exports before scaling.
- Set TRACKING_MODE to live only on the intended server. Set TRACKING_APP_URL to its public HTTPS origin. Set TRACKING_BOT_NAME without @, TRACKING_BOT_TOKEN and a random TRACKING_WEBHOOK_SECRET for a dedicated Telegram bot. Configure its webhook at /api/tracking/telegram with the matching Telegram secret token. The Link Telegram action issues a ten-minute pairing link. The bot sends generic messages without GPS coordinates. Do not replace another bot's webhook.
- For optional browser push set TRACKING_VAPID_PUBLIC, TRACKING_VAPID_PRIVATE and TRACKING_VAPID_SUBJECT. Generate a dedicated keypair with the web-push CLI and keep the private key server-side. Opt in from the active duty prompt. Test supported devices over HTTPS. The external channels depend on user opt-in and connectivity. No SMS provider is configured.
- OpenStreetMap supplies the basemap through Leaflet. The tile host receives requests for the viewed area. Assess hosting, tile capacity, access, retention and map privacy requirements before rollout. Raw reported GPS is not independent proof of attendance.

### Editing boundaries

In Live → Map, choose **Edit saved zone** or use **Edit** under **Assigned boundaries**. Drag the center handle to translate a zone. For a circle, drag the edge handle or enter a radius of 10–20,000 m. For a polygon, drag numbered corners, select + to split an edge, click the map to append a point or remove a numbered corner. Use 3–100 distinct corners without crossing edges. Measurements use a local projection and are approximate. Personnel markers are hidden during editing.

Save applies the boundary to future readings. Cancel discards the draft. Managers can lock and unlock zones. The server rejects stale versions and prevents edits and deletion while locked. **Live → History → Zone change history** shows before and after details, admin ID and EAT timestamp within the configured retention period. Sample mode uses the shared synthetic demo-operator identity.

### Participant rehearsal

In sample mode select **Preview roles** from Map or Location checks. Switch between volunteer, zone captain and supervisor, then choose an alert stage. The check card and team banner reuse the participant components. The clock, replies, team list actions and notification examples are simulated in the browser. They do not access GPS or send messages. A real in-person request stays open until a response or other resolution and never modifies attendance.

Before rollout verify with dedicated test accounts on HTTPS and real devices. Check location permissions, foreground pause and resume, browser push and Telegram delivery, in-person follow-up and the assigned team scope.

### Shared practice shift and desk tools

In development sample mode, open Practice shift and register three fictional profiles for an eight-hour AICC shift. Registration simulates approval and assignment. The three views share the local database and do not provision authentication accounts. After the volunteer responds, use My team as the captain to request another check. Switch to the volunteer to request assistance, then to the supervisor to review it. The separate Preview roles screen offers canned stages without changing the practice shift.

The alert bell shows unread current checks. Marking alerts read leaves checks open. Needs attention filters the roster and map, while clicking a count filters within the current search. Save filters stores field selections for the signed-in operator. Sample operators share the demo identity. A permitted manager or assigned lead can escalate a pending check or confirm physical verification. The latter closes only that check and does not create a GPS fix or update attendance. Incident assignment and investigation are deferred.

## Live persistence and local validation

`TRACKING_MODE=live` uses Supabase for checks, fixes, cached shift members, consent, zones, reviews, audit history, user settings and notification links. The authenticated server applies scope and permission checks. Anonymous and authenticated browser database roles cannot access the tracking tables or RPCs directly. A storage failure does not switch to local files. Device registrations used by course reminders and alert delivery share this store.

The board snapshot includes recent checks and members. Managed history reads the retained records. The map event stream reads only the revision marker. The server submits changes in an atomic batch and retries conflicts up to four times. Concurrent writes share a revision, so measure retry rates during the pilot. Retention defaults to 30 days and exempts configuration and boundaries. Keep notifications disabled until test devices are ready.

Run `npm run test:tracking` for simulations. To exercise migration 035 against disposable PostgreSQL, make `@electric-sql/pglite` available on NODE_PATH and run `TRACKING_TEST_SQL=1 npm run test:tracking`. The test intercepts HTTP, uses fictional identities, verifies denied database access, retries stale writes, checks notification reservations and exercises the API without a hosted project.
