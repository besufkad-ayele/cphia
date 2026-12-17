# Desk security rollout

## Before deployment

1. Have the super admin verify migrations 021 and 023 for admin device checks and 037 for assignment scope. Keep test fixtures off shared projects.
2. For shared admin login limits, apply migration 039 before setting `LOGIN_LIMIT_STORE=database`.
3. Install the frozen pnpm lockfile and verify admin sign-in and logout on staging.
4. Verify admin, captain and supervisor access with migration 037 active. Check volunteer check-in, protected document previews, registration photo uploads, Excel export, maps, installed apps, and same-origin framing over HTTPS. Old tabs with pending uploads must refresh and select files again.

## Operations

Each normalized admin login identity gets ten requests per minute. The local limiter resets on restart. The shared option adds a database counter. Configure traffic limits at the trusted ingress for attempts spread across multiple identities.

New shared media links expire after 24 hours. Previously issued links retain their original expiry. Review existing long-lived links separately with the storage administrator.

If activation fails, roll back the application and its settings together. Keep database records intact for investigation.
