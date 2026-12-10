# Feature map — CPHIA volunteer desk

| Document | Purpose |
| --- | --- |
| [built.md](./built.md) | What exists in the codebase |
| [planned.md](./planned.md) | Remaining polish / open product choices |

## Shipped in this epic (migrations 026–028+)

1. Multi-cohort person pool + per-cohort registration open + enroll API/UI  
2. Exclusive team assignment + primary/backup quotas  
3. Volunteer QR + attendance scan + scoped search for leads  
4. Volunteer portal (`/portal`) — email + phone + registration ID login  
5. Portal check-in with shared location → floor `locations`  
6. Replace-from-backup API  
7. Staffing, hours ledger, shift notes, broadcasts  

Apply SQL: `026_cohort_members_and_pool.sql`, `027_team_backup_and_exclusivity.sql`, `028_portal_ops_extensions.sql`.
