# Alert Center

## Local exercise

Use development mode with TRACKING_MODE=sample. Open /alert-preview, /admin/alerts or /portal/alerts. Use fictional data only. The admin shell shares its practice exercise with Live Floor during client-side navigation. The volunteer portal and standalone preview each have separate exercises. Switch roles in the same tab to follow a report. Reload to clear the exercise. The SOS link opens the form. Practice GPS uses a simulated pin. The exercise makes no API writes or external deliveries.

1. Choose Abebe and report a security threat with practice GPS.
2. Check the Hall B captain, supervisor and Meron. Check the admin inbox before and after advancing one minute. The seeded medical example is already overdue.
3. Choose Rahel and send an identified confidential report without GPS to Sara. Check Sara, Dawit and the super admin. Only Sara and Rahel can see the report, including the attachment.
4. Try cancellation with a reason, a private staff note, assignment and closure. Normal closure requires reporter confirmation. Delayed operational cases have a separate audited exception.
5. Switch to the super admin to edit global instructions, the contact number or additional categories. Built-in safety categories remain available.

## Routing

The server derives identity and scope from the signed-in account. Approved volunteers can report from an active team even off shift. Approved cohort membership without an active team falls back to the event desk. Zone captains report to their own supervisor first; a critical captain report also reaches management at once, and a captain whose team has no supervisor reports to management as before. Supervisors report to management. Operational reports require a landmark or a one-time GPS fix. Sexual harassment and sexual assault are always confidential. Other categories can be marked confidential. Confidential cases have no automatic escalation, map, operational totals or export. No volunteer scores or shift records are changed. Staffing allocation records a count only.

Critical reports go to assigned leads and, for medical emergencies, security threats and physical violence, the first active designated specialist of the matching type in admin ID order. Managers can reassign. Designations are global. No availability or duty rotation is inferred. If a space has no leads, management gets immediate access. Volunteers can explicitly include management on critical reports. Backup and manual escalation include management.

An unanswered volunteer alert sent to zone captains climbs the chain: zone captains, then the team's supervisors, then admins and incident managers, then super admins. Critical alerts always go to captains and supervisors together. A supervisor who has joined an alert stays on it. Each open alert shows the ladder: who has it now, and who joins next and when. The ladder uses the same rule as the inbox.

| Priority | Supervisor joins |
| --- | --- |
| Critical | At once |
| High | 30 seconds |
| Medium | 2 minutes |
| Normal | 5 minutes |

A captain's own alert reaches the supervisor at once and admins on the timers below.

| Priority | Admin and incident manager | Super admin |
| --- | --- | --- |
| Critical | 1 minute | 1 minute |
| High | 1 minute | 3 minutes |
| Medium | 5 minutes | 10 minutes |
| Normal | 10 minutes | 20 minutes |

After acknowledgment, unresolved reports use the same intervals plus four minutes from acknowledgment. Visibility is evaluated on reads. The inbox refreshes every 10 seconds while visible and the desk indicator every 15 seconds. One operational submission can wait in memory for reconnect while the reporting page stays open. Confidential reports require manual retry. Do not rely on this feature as the sole emergency channel.

## Deployment prerequisites

Live use is disabled by default. Apply migrations 033 and 034 only in an approved environment with the existing operational schema. Review data retention and on-call coverage first. Grant alerts.view to assigned team leads and dedicated responders. Management needs alerts.manage or super admin access. Configure alert_responders with active admin IDs and one responsibility each. Dedicated duty overrides ordinary desk access in this module. Medical and Security see only their assigned reports. Incident manager handles escalations. Safeguarding handles only selected confidential reports. Designate trusted safeguarding officers who are also incident managers with critical_closer=true to handle critical confidential reports. Ensure each route has coverage before enabling.

Set ALERT_CENTER=live outside sample mode only after integration testing. With external notices on, the reporter is also pushed when their alert is acknowledged, when a responder is on the way and when it is marked fixed and needs their confirmation. These pushes carry a name and the alert reference only, never the details; a confidential report gets a generic update notice. Only changes from the last 10 minutes are sent, so turning notices on does not replay old alerts. Optional external notices require ALERT_NOTIFICATIONS=live, TRACKING_MODE=live, the existing linked push or Telegram setup, an always-running Node process and staff opt-in under Alert Center. The scheduler checks reports every 10 seconds. Staff notices use generic text only. Notifications use Supabase device registrations from migration 035. Run a single always-on scheduler during the pilot. Verify end-to-end delivery, permission revocation, responder coverage and fallback channels before event use.

Run node --test tests/alerts.test.mjs tests/alerts-api.test.cjs with Node 24. The separate tests/alerts-db.cjs integration test needs @electric-sql/pglite on NODE_PATH and runs entirely in memory.

## Recipient selection

Open /alert-preview?role=captain for the receiver inbox or /alert-preview?role=v1&new=1 for the volunteer form. For a shared exercise, switch roles inside one tab. Routine volunteer alerts can go to assigned zone captains, supervisors or both. Only active, permitted groups for the chosen space are available. Routine lead reports can target admins, super admins or both. A single management group expands to the full management route at the super admin timeout or when escalated manually. Critical reports retain all assigned lead groups. Confidential reports always use the selected safeguarding officer.

## Resolution and closure

Active Alerts contains open operational cases. A staff resolution note moves the case to Pending Closure. Only the original reporter may choose Issue resolved or Issue still exists. The first choice enables authorized staff to close the case. The second reopens it immediately with a fresh acknowledgment timer. After 15 minutes without confirmation, operational reports become visible to management. Admins with management authority and super admins may close them with an explicit reason recorded in history. No automatic closure occurs. Confidential reports do not escalate or allow an override. History contains closed and cancelled operational alerts. Confidential cases remain in Confidential throughout this workflow.

The top-right siren shows submitted alerts awaiting acknowledgment. Staff see the incoming requests they can acknowledge. Volunteers see their own unanswered reports. The button opens the active queue or the restricted inbox when a confidential report needs attention. The badge refreshes with the inbox every 10 seconds and elsewhere every 15 seconds while visible. A dash means the count is unavailable.

## Phase 2 exercise

- Use Simulate offline delivery, send a fictional operational report, and uncheck the box. The queue retries with the original identifier and account. Navigating away, switching roles or refreshing discards a queued report. A failed online submission with uncertain delivery requires an inbox check.
- Open Quick SOS, supply a landmark, and hold for three seconds. Releasing early cancels. Sound and vibration are opt-in while the response screen is open, subject to device support.
- Busy, off-duty and unavailable specialists are skipped for new assignments. The availability setting does not revoke existing cases. Managers use Hand over with a required note. The new responder must acknowledge the case again.
- After Respond, the assigned responder can opt into foreground GPS updates every 12 seconds. Practice uses simulated coordinates. On scene records arrival manually. Position visibility requires current access, current owner, response cycle and a fix under 45 seconds old. Cleanup runs every minute on a running Node server. No route trail is stored.
- Live Floor shows red incident pins and blue responder pins. Select a pin to open the incident. Heatmap groups authorized operational reports with GPS in approximate 22-metre cells, excluding cancellations. Same-category open reports in the same space within 15 minutes are flagged for human review without merging.
- Admins may post a 30-minute in-app notice for a space. Super admins may activate an event-wide notice across the event's spaces. Each audience has one current message. Using End notice removes it. The portal and desk show notices on refresh. No bulk external messages are sent. In practice switch roles within one exercise to verify the audience.
- Advance 15 minutes after resolution to test overdue review and mandatory override reasoning. Verify actual device permissions, map connectivity, notification channels and scheduled cleanup in an approved staging deployment before live use.

## Phase 3 operational reports

Open /admin/alerts?tab=reports or /alert-preview?role=desk&tab=reports for the practice dashboard. The default range is seven calendar days in East Africa Time, including today. Change the inclusive range up to 366 days. The comparison uses the same number of immediately preceding calendar days, with identical event, space, category, priority and current status filters. Today's results cover only the elapsed part of the day. Historical status is the current status of incidents submitted in that period.

The first acknowledgment or response is measured from original submission. Handovers and reopenings start a fresh operational timer without resetting first-response analytics. Cancelled cases and cases awaiting their first response within target are excluded from the on-time rate. Resolution time runs to the latest resolution of a currently resolved or closed case. Recurrence flags three or more non-cancelled reports in the same category and space. These counts are reports, not verified distinct incidents. No personal score is produced.

Staff see only the operational reports available to their role. The safeguarding inbox is excluded. Excel exports include summaries, time series and a minimal incident register with references. The print view excludes the detailed register and the surrounding app. Practice includes fictional closed incidents for the preceding 13 days. Run node --import tsx --test tests/alerts-analytics.test.ts to verify metrics, practice access and Excel output.
