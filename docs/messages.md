# Team messages

Messages follow the chain of command and are always worked out on the server:

| Sender | Can reach |
| --- | --- |
| Captain | The volunteers assigned to them |
| Supervisor | Volunteers and captains in their teams, including captains with nobody assigned yet |
| Admin with **Send broadcasts**, super admin | Volunteers, captains and supervisors of one event, optionally only some teams |

Leads write from **Messages** on the leadership desk. The event desk writes from **Broadcasts**. Volunteers see messages on their home page. Before sending, the composer shows how many people the message reaches. Recipients are fixed when it is sent. A message counts as seen after it has been on the recipient's screen for two seconds; the sender sees "31 of 47 have seen this". Each sender can send 30 messages an hour. Messages are up to 1,000 characters.

Pushes go only from a live server (TRACKING_MODE=live) to phones with notifications on. The push says who wrote, never the message text. Email broadcasts are unchanged and stay on the same page.

Migration 046 adds the tables. Apply it after 045. Test with `node --test tests/messages.test.cjs`.
