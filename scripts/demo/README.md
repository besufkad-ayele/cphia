# Demo accounts

Fictional accounts for trying every role, inside their own demo event ("CPHIA demo event (not real)"),
with one team ("Demo Hall (not real)"): Demo Admin, Demo Supervisor over Demo Captain, and three
volunteers. Volunteers 1 and 2 report to Demo Captain; volunteer 3 has no captain, so a chain drill
shows a broken link.

| Role | Sign in at | Sign-in details |
| --- | --- | --- |
| Admin | /admin/login | demo.admin@cphia-demo.invalid + demo password |
| Supervisor | /admin/login (opens /leadership) | demo.supervisor@cphia-demo.invalid + demo password |
| Zone captain | /admin/login (opens /leadership) | demo.captain@cphia-demo.invalid + demo password |
| Volunteer 1 | /portal/login | DEMO-0001 · demo.volunteer1@cphia-demo.invalid · +251900000901 |
| Volunteer 2 | /portal/login | DEMO-0002 · demo.volunteer2@cphia-demo.invalid · +251900000902 |
| Volunteer 3 | /portal/login | DEMO-0003 · demo.volunteer3@cphia-demo.invalid · +251900000903 |

The demo password is kept in the team's sheet, never in this repository.

1. **Create:** the super admin opens `seed-demo.sql`, puts the demo password in the `pw` line, and runs it
   in the Supabase SQL editor. Re-run it on each day of testing to refresh the demo shift.
2. **Remove:** run `remove-demo.sql` before the event goes live. It deletes the demo people, event, team and
   everything they created in it (messages, alerts, drills, course records, live tracking rows). Real
   records are kept.

The demo admin is a real desk account without staff or role management. With its password, anyone can see
real volunteers' data, send team messages and start drills. Keep the sheet private and remove the demo
before go-live.

Both scripts were checked against migrations 001–047 on a throwaway database, including running each twice.
