# What remains / polish

Core roadmap from the desk conversation is **implemented** (see [built.md](./built.md)). Remaining items are polish, not greenfield modules.

## Apply before use

Run migrations `026`, `027`, and `028` on Supabase. Grant new role keys (`staffing`, `hours`, `broadcasts`) on `/admin/roles` for accounts that need them. Super admin already receives all modules.

## Follow-ups (optional)

| Item | Note |
| --- | --- |
| Native QR package | Card uses `api.qrserver.com` image; swap to local `qrcode` when npm install is reliable |
| Camera barcode scan | Scan dialog + manual/HW input shipped; live camera via `BarcodeDetector` where supported (needs HTTPS on LAN) |
| Broadcast mailer | Reuses registration email template; add a dedicated notice template |
| Hours late trim | Close uses full scheduled minutes for present/late; refine late deduction |
| Team UI quotas | API enforces required/backup + exclusivity; deepen team detail controls (role toggle, replace button) |
| Form field UI in portal | Portal marks required forms complete; richer per-field rendering can follow |
| Cohort-scoped volunteer list | Membership exists; desk list filter by `ops_cohort_members` can be tightened further |
| Decision emails on review | Still not automated |

## Locked product decisions (shipped as)

- Same stable `registration_id` / QR across cohorts  
- Portal auth: email + phone + registration ID  
- Hard block: one active team membership per cohort  
- Backup quotas on teams  
- Location at portal check-in + floor locations payload  
