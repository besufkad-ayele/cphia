# CPHIA courses

This package updates an existing CPHIA checkout. It contains the changed source files, migration and tests only. Preserve local configuration and review any overlapping edits before copying files.

## Activation

1. Use a staging Supabase project with migrations through 028. Run `supabase/migrations/029_courses.sql`, then `supabase/migrations/030_training_bookings.sql`, `supabase/migrations/031_course_versions.sql` and `supabase/migrations/032_course_audience.sql` in its SQL editor as the migration owner. Skip migrations already applied. Migration 029 adds two tables, a restricted directory view, a readiness function, an event setting, role grants and the private course-media bucket. It does not open registration or update operational attendance.
2. Run `tests/course-storage.sql` in staging with an active team and an approved volunteer in the same event. This smoke test rolls back its changes. Check that the storage project allows the intended file sizes and MIME types. The editor accepts up to 50 MB, subject to the project's own limits.
3. Build the updated app and sign in again to refresh permission claims. Super admins can manage courses. Existing admin and cohort lead roles receive course management. Review historical custom roles under Roles. Add **Manage courses** only to approved course managers. The global management permission covers every event.
4. Under **Courses → Course library**, create a draft and add one or more lessons. Select a required viewing percentage per video. A direct HTTPS video link must point to a playable file. The download control defaults to off. This is a player setting, not copy protection. Playback is reported by the browser and is not proof of attention.
5. Review the lesson text, resources, answer key and optional in-person schedule. Times are East Africa Time. Publish, then choose **Assign and track**. Select an individual or filter by sector, role or space. Selecting all includes every page of matches. Manual assignment is a snapshot. Use Target Audience in Overview to assign automatically on publication. Duplicate a course to change published rules and request a fresh acknowledgment.
6. Open **My courses** on the desk for captains and supervisors or **Courses** in the volunteer portal. Test playback, acknowledgment, a quiz retry and completion. Each completed assignment receives a unique certificate that participants can print or save as a PDF.
7. In **Team training**, verify a supervisor sees only the assigned spaces and a captain sees their own volunteers. Enable **Draft courses** for supervisors who should write drafts. Only admins with management access publish. Supervisors can verify in-person attendance from the scheduled start. Captains need the additional training attendance permission. Staff cannot verify their own attendance. Training attendance does not credit paid hours.
8. Under **Deployment**, leave warnings on or choose blocking per event. This applies to new roster placements and promotions where an assigned, published mandatory course is incomplete. Existing placements are unchanged. Strict mode cannot be bypassed by accepting a warning.
9. Confirm filtered Excel exports and portal reminders. After staging checks, apply the same migrations before releasing the code to production. Do not rerun unrelated earlier migrations.

## Checks

With Node 24 and project dependencies installed, run `node --test tests/course-api.test.cjs tests/courses.test.mjs` and `node_modules/.bin/tsc --noEmit`. The API tests use in-memory test doubles for authentication and database operations. They do not contact Supabase. The storage check is separate.


## Course editor and Phase 2

In **Courses → Course library**, choose **New course** or **Edit draft**. Switching tabs keeps unsaved changes. **Save draft** saves the entire course. Published courses can be duplicated for changes to instructional content. Review a duplicate's session dates and prerequisites before publishing.

- **Overview** controls course details, certificate signatory, learning order and prerequisites. Assigning a course also assigns its dependencies once. Locked content and private resources require completion of the prerequisite courses.
- **Videos** accepts direct HTTPS files and, on live accounts, private uploads. Downloads are off by default. Viewing thresholds use distinct played ranges. Forward seeks, played seconds and approximate replay seconds are browser measurements.
- **Lessons** includes rules, text, PDFs, audio, images and links.
- **Quizzes** supports a per-course bank, random selection, shuffled choices, time limits, cooldowns and attempt limits. Zero means unrestricted, or all questions for a draw. A timed attempt keeps its server start time on refresh. A timeout counts as zero on submission. Unsaved answers are local. Admins grade written responses under **Team training**.
- **Physical Training** supports one required visit across alternative sessions, capacity limits and makeup dates. Choose the instructor, venue, times in EAT and online requirement per session. The optional GPS check compares a one-time position and accuracy radius with the venue. The course record retains only the arrival method, actor and time. Staff must still verify attendance. Where the browser supports BarcodeDetector, staff can scan the learner's QR to find a filtered enrollment and confirm arrival. Manual entry remains available. Arrival more than 15 minutes after start is late. Check-out before the end is flagged. Direct attendance marking has no observed departure.

Under **Team training**, use filters to inspect analytics, export Excel, print a report or print certificates. Admins can reschedule or cancel a future session. When cancelling the only option, reschedule it to reopen attendance. Cancellation does not waive a required session. Review the GPS center if a venue changes. Certificates have a typed signatory and a public QR verification link on the issuing origin. The public result confirms the course, date and status, without learner details. Revocation does not reverse course completion. Reissue changes the number and invalidates the previous link.

**Deployment** shows readiness for assigned mandatory courses. Warnings on team placements and operational shift scheduling require a reason recorded in the activity log. Blocking events reject overrides. Staffing shows counts by sector for the events scheduled on the selected date. New volunteers need assignments before requirements apply.

## Delivery and staging checks

In-app alerts include new assignments, changed sessions, failed quizzes, and deadlines at 72, 48, 24 and 2 hours before the end of the due date in Addis Ababa. Team escalations are in-app for captains at overdue, supervisors after 24 hours and managers after 48 hours. Reload to fetch new assignments and team changes.

Push reminders are on by default for anyone whose phone is registered for notifications; each person can turn them off under **Training reminders**, and that choice is kept. Email reminders stay opt-in. A persistent Node server runs the dispatch loop every 15 minutes only with COURSE_NOTIFICATIONS=live outside tracking sample mode. Email needs each account to opt in under **Training reminders**. Email needs RESEND_API_KEY and EMAIL_FROM. Push uses the existing live tracking device registration, TRACKING_MODE=live and TRACKING_VAPID_PUBLIC, TRACKING_VAPID_PRIVATE and TRACKING_VAPID_SUBJECT. Use test recipients and a staging origin before enabling real delivery.

Run tests/course-bookings.sql after tests/course-storage.sql on staging with two approved volunteers in one event. Both roll back. Also race two booking requests for a one-seat session and verify exactly one succeeds. Check private video playback, camera permissions, GPS accuracy, print layout, verification after revocation, and reminder deduplication before release. Practice mode is ephemeral and does not exercise hosted storage, external delivery or live certificate verification.

The QR encoder in lib/course-qr comes from qrcode-terminal's bundled QRCode implementation by Kazuhiko Arase. It runs locally without transmitting certificate numbers to another service.

## Course versions

In Course library, choose Create new version on the current published course. Record changes in Overview and review dates, file references, prerequisites and session settings before publishing. This creates a separate course record tied to the original series. The technical revision counter tracks concurrent edits independently from the version number. Only managers create and restore versions. One draft per series can be edited at a time.

Version history shows the source and release notes. Restore as new draft copies an earlier version into the next number. Duplicate starts a separate series. Publishing keeps existing assignments, mandatory requirements, scores, attendance and certificates on their original version. In Team training, select the new version, optionally filter the roster, use Select from earlier versions, review the count and assign. Each new assignment starts fresh. Archive obsolete versions explicitly when appropriate. Archived versions retain certificates and stop contributing to deployment requirements.

## Achievements

Learners earn 10 XP for each completed lesson, 25 for passing a quiz, 25 for verified attendance and 50 for completion. Only the highest score per course series counts toward levels. Every 100 XP adds a level. Badges include completing a first lesson, acknowledging rules, achieving a perfect score, attending in person and finishing 1, 3, 5, 10 and 25 distinct courses. XP is derived from verified course records and has no effect on paid hours, eligibility or certificates.

Leaderboard participation defaults to off. In Overview an author can offer an anonymous leaderboard for a course. A learner can join or leave on the published course page, even after completing it. Participants see the highest ten entries plus their own rank. Equal scores share ranks. No names, identifiers or answers are included. The fictional orientation enables the option for testing.

## Isolated checks

Run `node --test tests/course-api.test.cjs tests/courses.test.mjs` for course behavior and local doubles for media signing, email and push. The SQL harness uses PGlite in memory and never connects to a configured project. Its fixtures are for an empty, disposable database only. To run it without modifying app dependencies, use the following commands from the repository root.

```sh
testdir=$(mktemp -d)
npm install --prefix "$testdir" --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.14
NODE_PATH="$testdir/node_modules" node tests/course-local.cjs
```

The harness runs 029–032 and the rollback checks, validates version uniqueness and queues two competing seat requests. It has a single connection. Separate-connection races and hosted providers require separate integration testing.

## Target Audience

Course managers can select Everyone or combine Volunteers, Zone Captains, Supervisors, sectors, teams and individual participants under Overview. The preview is a union of matching approved volunteers and active leaders in the chosen event. A person matching multiple options receives one assignment. Leaving the selection empty keeps manual assignment. Changing events, duplicating or creating a new version clears audience selections. Only managers can view and change the targeting rules.

Migration 032 publishes the course and assigns its audience and prerequisites in one transaction. The preview count may change if the roster changes before publication. The optional automatic setting also assigns new matches after approval or roster changes. Existing progress is preserved when participants leave a group. Archiving the course stops new automatic assignments.

## Follow-up by team

**Team training** opens with **Overdue training**: every published, mandatory course past its deadline, with the people who have not finished it grouped by team and by the captain each volunteer reports to. Captains and supervisors who are overdue themselves are grouped as "Captains and supervisors". Leads see only their own people; the event desk sees everyone. **Remind** posts a reminder in the learner's My courses and, with push on, sends it to their phone. Each person is reminded at most once every 12 hours, whoever presses the button. The desk's Training reminders list shows one line per course ("Safety briefing · 37 overdue") instead of one line per person.

Supervisors with **courses.monitor** can assign any published course in their event to their own volunteers and captains from Team training. Captains cannot assign. Managers keep every other action.
