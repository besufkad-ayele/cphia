# What has been built

Snapshot after implementing the full planned roadmap (migrations `026`–`028`).

## Public

- `/register` — multi-step intake; cohort-aware open gate; **EXISTING_POOL** → enroll confirm without a second identity  
- `/api/register/enroll` — join open cohort with email + phone + registration ID  
- `/status` — application status lookup  
- Volunteer ID card with **QR** (registration ID)  
- `/portal` — volunteer portal (login with email + phone + ID); profile; forms (≥2 of required); deployment; **check-in + location consent / GPS required**; **Install as app** (separate volunteer icon)

## Desk

- Volunteers, review workflow, exports, photos  
- Cohorts with **`registration_open`** per event; membership table `ops_cohort_members`  
- Teams / operational spaces — supervisors, zone captains; **exclusive one-space membership per cohort**; **required_count / backup_count**; **assignment_role** primary|backup  
- `POST /api/admin/teams/[id]/replace` — promote backup  
- Shifts & blocks; attendance sheets; **Scan ID** (camera); scoped search for floor leads  
- Desk **Install as app** (sidebar + mobile menu; separate desk icon)  

- Live floor + **locations** from portal check-ins  
- Forms with **required_for_portal**  
- Staffing (`/admin/staffing`), Hours (`/admin/hours` + close shift), Broadcasts (`/admin/broadcasts`), shift notes API  
- Roles / users / capabilities including staffing, hours, broadcasts  
- Ops pulse (desk owners); registration gate toggle (per cohort)

## Data highlights

| Area | Tables |
| --- | --- |
| Pool / membership | `ops_cohort_members`, `ops_cohorts.registration_open` |
| Teams | `ops_teams.required_count`, `backup_count`; `ops_team_members.assignment_role` |
| Portal / floor | `ops_forms.required_for_portal`, `ops_checkin_locations`, `registrations.location_request_at` |
| Ledger / comms | `ops_shift_hours`, `ops_shift_notes`, `ops_broadcasts`, `ops_broadcast_recipients` |

## Apply migrations

```text
supabase/migrations/026_cohort_members_and_pool.sql
supabase/migrations/027_team_backup_and_exclusivity.sql
supabase/migrations/028_portal_ops_extensions.sql
```
