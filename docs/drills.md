# Chain drill

A 30-minute practice that tests the real chain of command before the event. Run it from **Alerts** on the event desk (super admins and accounts with **alerts.manage**). Choose the event and, optionally, some teams.

1. Every approved volunteer in scope gets a practice push and a dashed **Drill · practice only** card on their home page with one button: **I'm here**.
2. Their captain gets a push on the first check-in and answers from the drill card on the leadership desk, one by one or **Answer all**.
3. A check-in the captain has not answered after 2 minutes also reaches the team's supervisors; after 5 minutes it counts as reaching admins and the person who started the drill is pushed. These are the Medium alert timings.

The **coverage map** shows each team in red, amber, green or grey, with check-ins, answers and the team's median answer time, and lists every broken link by name: no supervisor, volunteers with no captain, captains or supervisors with no phone registered, captains who did not answer, volunteers with no phone, check-ins that reached admins. The chain is taken as it stood when the drill started.

Drills never create alerts, so incident reports, counts and exports are unchanged. The map is a coverage check for fixing the chain, not a score for anyone. Drills are off in practice mode (TRACKING_MODE=sample). Pushes need a live server; the supervisor and admin calls run with the alert notification scheduler (ALERT_NOTIFICATIONS=live). Without pushes, the cards still work in the app.

Migration 047 adds the tables. Apply it after 046. Test with `node --test tests/drills.test.cjs`.
