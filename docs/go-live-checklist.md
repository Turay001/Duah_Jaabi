# Duah Jaabi — Go-live checklist (owner actions)

This checklist covers owner-only steps. The agent must not run login, link, push,
or secret-setting commands. Never commit secrets, tokens, passwords, Twilio
credentials, or `.env`.

Confirmed hosted project ref (owner-confirmed): `abrizmzciamrwriqlwzv`
(`https://abrizmzciamrwriqlwzv.supabase.co`).

> **Local vs hosted**: `supabase/config.toml` configures the local Docker stack
> only. Its `test_otp` numbers and `local-test-only` Twilio placeholder are never
> pushed to hosted. `supabase db push` applies `supabase/migrations/` only; hosted
> Auth (SMS provider, TOTP, redirect URLs) is configured in the Supabase
> Dashboard.

## 1) Configure Twilio SMS + TOTP in hosted Supabase Dashboard

Do this before testing registration on real phones:

1. Supabase Dashboard > **Authentication > Providers > Phone**.
2. Enable the phone provider and choose **Twilio** or **Twilio Verify**:
   - Enter Twilio `Account SID`, `Auth Token`, and **Messaging Service SID**
     (or Verify Service SID if using Twilio Verify).
   - Set the SMS template, e.g. `Your Duah Jaabi verification code is {{ .Code }}`.
   - Confirm phone signups are allowed (`allow_new_signups`) and OTP length/expiry.
3. Supabase Dashboard > **Authentication > MFA**: enable **TOTP**
   (`enroll_enabled` and `verify_enabled`). Phone MFA can remain disabled;
   admin second factor uses an authenticator app.
4. Supabase Dashboard > **Authentication > URL Configuration**: add
   `https://<your-domain>/auth` (and `http://127.0.0.1:8080` for local dev) to
   **Redirect URLs**. Set Site URL to `https://<your-domain>`.
5. Review Authentication > Rate Limits so SMS sending is protected without
   blocking legitimate registrations.
6. Send a real OTP to a Sierra Leone `+232` number and verify sign-in works.
   Remove any test phone numbers/OTP overrides before public launch.

## 2) Link and push Supabase migrations (owner runs)

From the repo root (`Duah_Jaba/`):

```sh
npx supabase login
npx supabase link --project-ref abrizmzciamrwriqlwzv
npx supabase db push --dry-run
npx supabase db push
```

Review the dry-run output before pushing. After the schema is pushed, regenerate
types from the hosted project and review the diff:

```sh
npx supabase gen types typescript --project-id abrizmzciamrwriqlwzv > src/integrations/supabase/types.ts
```

## 3) Set environment variables (local / hosted)

Public (used by the production build; keep `.env` out of git):

- `VITE_SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY=<hosted publishable/anon key>`

Server-only (NEVER in browser bundle, NEVER committed):

- `SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=<hosted publishable/anon key>`
- `SUPABASE_SERVICE_ROLE_KEY=<hosted service role key>`
- `CARD_SIGNING_KEY=<random secret>`
- `MEMBER_ENCRYPTION_KEY=<random secret>`

Generate the two secrets with a secure random generator:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run it twice (once per key). **Back up `CARD_SIGNING_KEY` and
`MEMBER_ENCRYPTION_KEY` securely.** Losing `MEMBER_ENCRYPTION_KEY` makes
encrypted private fields unrecoverable; losing `CARD_SIGNING_KEY` invalidates
existing card verification tokens.

Leave `VITE_FEATURE_ROLE_MANAGEMENT`, `VITE_FEATURE_DELETION_PROCESSING`, and
`VITE_FEATURE_SUSPENDED` unset/off in production unless the corresponding
migrations are confirmed applied and the owner wants those admin UIs enabled.

## 4) Storage buckets

Migrations create definitions/policies for:

- `member-photos` (private)
- `paper-forms` (private)

After `db push`, confirm in Supabase Dashboard > Storage that both buckets exist
and are private. If policies need adjustment, add a tracked migration rather
than ad-hoc production SQL.

## 5) First super admin + TOTP (AAL2)

1. Create/sign in the first admin user with a real phone number via OTP.
2. In the Supabase SQL editor, grant `super_admin` for that user (chapter NULL).
   Replace the UUID:
   ```sql
   insert into public.user_roles (user_id, role, chapter_id)
   values ('<USER_UUID>', 'super_admin', null);
   ```
3. Sign in as that admin and enroll an authenticator app (TOTP) on the Admin
   page MFA gate.
4. Confirm admin actions require AAL2 (second factor) before any data opens.

## 6) Cloudflare production secrets

Set server-only secrets with Wrangler (never in committed files):

```sh
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_PUBLISHABLE_KEY
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
wrangler secret put CARD_SIGNING_KEY
wrangler secret put MEMBER_ENCRYPTION_KEY
```

Provide public Vite vars in the Cloudflare build environment:
`VITE_SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co` and
`VITE_SUPABASE_PUBLISHABLE_KEY=<hosted publishable/anon key>`.

## 7) Final verification before go-live

- `bunx tsc --noEmit`, `bun run test`, `bun run build`, `python scripts/perf-budget.py`.
- Register a member on a real `+232` phone with photo (real device / slow network).
- Submit registration; confirm PENDING state.
- Approve as chapter admin after TOTP (AAL2); confirm card ID and QR.
- Walk-in paper-form enrollment with passport photo + signed paper form photo;
  confirm same-phone OTP sign-in sees the member's own profile and card.
- Public verify: confirm allowed fields and status only, no private fields.
- Suspend / reinstate / revoke and confirm status on public verify.
- Export own data: confirm private fields are included for the owner only.
- Confirm no private fields appear on public pages/directories.
