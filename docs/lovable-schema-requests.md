# Schema and RPC requests for Lovable Cloud

These changes belong in Lovable's database editor / migrations — do not edit
`drizzle/migrations/` by hand in this repo. Each item maps to a feature flag in
`src/lib/feature-flags.ts` so the UI stays off until the corresponding database
object exists.

| #   | Request                                                       | UI flag                            | Status         |
| --- | ------------------------------------------------------------- | ---------------------------------- | -------------- |
| 1   | Relax `validate_profile` photo requirement (decision pending) | —                                  | Owner question |
| 2   | Chapter-scope and lock down `admin_growth`                    | —                                  | Backend-only   |
| 3   | Append-only `consent_records`                                 | —                                  | Backend-only   |
| 4   | `suspended` status + suspend/reinstate action                 | `VITE_FEATURE_SUSPENDED`           | Off            |
| 5   | `last_card_opened_at` + `touch_card_open` RPC                 | —                                  | Backend-only   |
| 6   | Role-management RPCs                                          | `VITE_FEATURE_ROLE_MANAGEMENT`     | Off            |
| 7   | Deletion-processing RPC + deletion audit                      | `VITE_FEATURE_DELETION_PROCESSING` | Off            |
| 8   | Walk-in paper-form enrollment RPC                             | `VITE_FEATURE_WALK_IN`             | Off            |

## 1. `validate_profile` photo requirement (needs owner decision)

`0001_membership_profile_and_growth_actions.sql` defines
`validate_profile()` with `NEW.photo_path IS NULL` as a blocking condition for
`PENDING`. The Milestone 1 spec lists full name, sex, chapter and area/zone as
required and does not list photo as blocking. Ask the owner to confirm whether
photo remains mandatory at submission. If not, drop the `NEW.photo_path IS NULL`
clause from the trigger and keep the photo check in `save_registration` only
when the association wants it.

## 2. Chapter-scoped `admin_growth`

`admin_growth()` is currently `SECURITY INVOKER` and relies on RLS to filter
rows. Request `SECURITY DEFINER` with an explicit
`IF NOT public.can_admin(<chapter>) THEN RAISE EXCEPTION` (or `super_admin`
branch) and an explicit `WHERE p.chapter_id` filter on every count so a chapter
administrator can never infer another chapter's totals, even if RLS changes.

## 3. Append-only consent records

`consent_records` has `GRANT SELECT TO authenticated` but no immutability
trigger. Request a `BEFORE UPDATE OR DELETE` trigger raising an exception,
matching `audit_logs`, plus `REVOKE UPDATE, DELETE` for all non-service roles.

## 4. `suspended` status and `set_member_status`

Add `'SUSPENDED'` to the `profiles.status` CHECK constraint and add
`set_member_status(mid uuid, status text, reason text)` accepting `APPROVED`,
`REJECTED` and `SUSPENDED` (chapter-scoped `can_admin` + AAL2, reason required,
audit logged). Keep `admin_member_action` for `reject` and `revoke`. Make
`verify_membership` return `'SUSPENDED'` when the profile is suspended while
the card is not revoked. UI is gated by `VITE_FEATURE_SUSPENDED=true`.

## 5. `last_card_opened_at` and `touch_card_open`

Add `last_card_opened_at timestamptz` to `membership_cards`, a
`touch_card_open()` RPC callable with the valid card token or as the member,
and update `admin_growth().active` to count cards opened in the last 60 days
(the active-member growth metric). Keep `touch_member()` for general presence.

## 6. Role-management RPC

Request `set_user_role(target_id uuid, role app_role, chapter_id uuid, grant boolean)` requiring
`super_admin` + `aal2`, validating the chapter, preventing removal of the last
super admin, and writing to `audit_logs`. UI is gated by
`VITE_FEATURE_ROLE_MANAGEMENT=true`.

## 7. Deletion-processing RPC and audit

`deletion_requests` is currently self-insert only with no processor. Request
`process_deletion_request(member_id uuid)` requiring
`super_admin` + `aal2`, deleting the member's photo objects, profile and
auth user, and appending an append-only audit entry before deletion. UI is
gated by `VITE_FEATURE_DELETION_PROCESSING=true`.

## 8. Walk-in / paper-form enrollment

`profiles` already has `paper_form_no`, `paper_photo_path` and `registered_by`,
but no RPC submits a paper form. Request
`register_walk_in(member_id uuid, payload jsonb)` requiring chapter-scoped
`can_admin` + `aal2`. It updates an existing member profile (created when the
association sets up the member or the member signs in), validates the required
details, records the paper form number, optional paper photograph, paper
consent/declaration record and audit log, and sets status to `PENDING` for the
normal approval queue. UI is gated by `VITE_FEATURE_WALK_IN=true` (see
`/admin/walk-in`).
