# Milestone 1 security review

Scope: `src/lib/member-api.functions.ts`, `src/lib/membership.server.ts`,
`src/integrations/supabase/auth-middleware.ts`, `src/server.ts`,
`supabase/migrations/` (RLS/RPC/storage policies),
`src/lib/card-cache.ts`, `src/lib/offline.ts`, `vite.config.ts`.

## Controls verified

- **Authentication**: every private server function uses `requireSupabaseAuth`,
  which validates the Bearer JWT with `supabase.auth.getClaims(token)` before
  creating a user-scoped client. Generated browser clients only use
  `VITE_SUPABASE_PUBLISHABLE_KEY`; service-role access is confined to
  `client.server.ts` (used only for short-lived signed public verification photos).
- **Roles and AAL2**: `can_admin(chapter_id)` in SQL requires `auth.jwt()->>'aal' = 'aal2'`
  plus a `district_admin` role for that chapter or `super_admin`. RLS on
  `profiles`, `consent_records`, `membership_cards`, `audit_logs`, `fee_records`
  and `storage.objects` enforces the same scope. `getAdminData` additionally
  checks `claims['aal'] === 'aal2'` before returning any member rows, and the
  admin UI shows the MFA gate first.
- **RPC-only status transitions**: `approve_member`, `admin_member_action`,
  `record_member_fee`, `update_chapter_code`, `save_registration` and
  `save_optional_profile` are `SECURITY DEFINER` RPCs with access checks;
  clients have `SELECT` (and self-insert on `deletion_requests`) only.
  `audit_logs` has an immutable trigger (`BEFORE UPDATE OR DELETE` raises).
- **Private fields**: `tribe_clan`, `marital_status`, `spouse_name`,
  `next_of_kin_name`, `next_of_kin_phone` are encrypted with AES-GCM
  (`MEMBER_ENCRYPTION_KEY`) in `saveOptionalProfile` and never appear in
  directories, public verification, the offline card snapshot, or the admin
  column list. `exportMyData` returns decrypted fields to the owner only and
  strips the `private_encrypted` blob. Admin member queries were narrowed to
  explicit columns so encrypted private blobs are not shipped to admin browsers.
- **Card tokens**: HMAC-SHA256 signatures bound to `CARD_SIGNING_KEY` via
  `cardToken`/`validToken` (constant-time compare); only the SHA-256 hash is
  stored in `membership_cards.token_hash`. `verify_membership` returns only
  name, photo path, chapter, category and status.
- **Caching**: `/verify/` responses carry `Cache-Control: no-store, no-cache,
  must-revalidate` and `X-Robots-Tag: noindex`; `verifyCard`, `getDashboard`,
  `getAdminData`, `getDraft` and `exportMyData` set `no-store`. Offline
  verification refuses to display a cached ACTIVE badge. SSR HTML for
  `/dashboard` was measured as a PII-free shell (7,526 B, no name, phone or
  encrypted blob). `clearMemberCache` deletes the public-only card snapshot and
  Workbox runtime caches on sign-out.
- **Injection**: user-supplied strings render as React text; no
  `dangerouslySetInnerHTML` in feature code (the only occurrence is an unused
  shadcn chart primitive). All server function inputs are validated with zod.

## Follow-ups before public launch

- Confirm hosted Supabase Auth is configured for the chosen sign-in mode (SMS OTP provider, or password mode settings) and that TOTP MFA is enabled for admins.
- Confirm legal contact/retention details in `/privacy` and `/terms` are approved by the association before launch.
- Verify production secrets are set in Cloudflare (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CARD_SIGNING_KEY`, `MEMBER_ENCRYPTION_KEY`, and `AUTH_MODE`/Turnstile secrets as used).
- Re-run the real-device smoke checklist on the hosted deployment (real +232 phone flow, AAL2 admin actions, walk-in, verify, suspend/revoke, export, deletion).
