# Duah Jaabi — Production go-live checklist (owner actions)

Owner-only checklist for launching Milestone 1. The agent must **not** run
`supabase login`, `supabase link`, `supabase db push`, secret-setting commands,
or any command against hosted Supabase. Never commit secrets, tokens, passwords,
SMS provider credentials, or `.env`.

Owner-confirmed **production** project ref: `abrizmzciamrwriqlwzv`
(`https://abrizmzciamrwriqlwzv.supabase.co`). Treat this ref as **blocked** for
local test/seed/cleanup scripts; production keys must exist only in Cloudflare
secrets and the Supabase Dashboard, never in `.env.local` on a developer machine.

> **Rotation:** Any production key that was ever pasted into chat or a terminal
> log must be treated as exposed and **rotated** in the Supabase Dashboard
> (and updated in Cloudflare secrets) before go-live. Never reuse pasted keys,
> and never paste keys into the repo, issues, chat, or logs.

> **Local vs hosted**: `supabase/config.toml` configures the optional local
> Docker stack only. Local test values are never pushed to hosted.
> `supabase db push --remote` applies `supabase/migrations/` only; hosted Auth
> settings are configured in the Supabase Dashboard. Never run
> `supabase db reset --linked`.

## Current local verification status (this machine)

Only commands actually run here are listed:

- `bun run check` — PASS: `tsc --noEmit` + 7 test files, 39 tests passed, 0 failed, 0 skipped.
- `bun run build` — PASS (`built in 1.54s`).
- `bun run test:staging:rls` — 2 test files failed, 4 passed, 89 failed, 0 skipped
  (93 total). The 4 passing are the DB-independent source-level privacy rules.
  The 89 failures are the loud project-ref guard: `.env.local` has no
  `SUPABASE_PROJECT_REF_ALLOWED` / `SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED`
  and `SUPABASE_URL` is not a configured staging target. No Docker/local
  Supabase was started; no hosted commands were run.

**Not yet verified:** hosted RLS suite, staging browser E2E, hosted email OTP
delivery, custom SMTP, real-device registration/photo upload, Turnstile in
production. SMS mode is not verified on staging and is **not** a launch mode.

## 0) Staging gate (complete before production)

Local development uses a separate hosted **staging** project
(`docs/staging.md`). Production credentials must never be put in `.env.local`.

- [ ] Owner creates/uses a staging Supabase project (ref != `abrizmzciamrwriqlwzv`).
- [ ] Owner fills `.env.local` (gitignored; names in `.env.example`) with staging
      values: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
      `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
      `SUPABASE_SERVICE_ROLE_KEY`, `CARD_SIGNING_KEY`,
      `MEMBER_ENCRYPTION_KEY`, `AUTH_MODE=email`, `VITE_AUTH_MODE=email`,
      `TURNSTILE_DISABLED=1` (local dev only),
      `SUPABASE_PROJECT_REF_ALLOWED=<staging-ref>`,
      `SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED=abrizmzciamrwriqlwzv`.
- [ ] Owner runs (against **staging** only; PowerShell commands):

      ```powershell
              npx supabase link --project-ref <staging-ref>
              npx supabase db push --remote=<staging-ref> --dry-run
              npx supabase db push --remote=<staging-ref>
              npx supabase gen types typescript --remote=<staging-ref> | Out-File -Encoding utf8 src/integrations/supabase/types.ts
              node scripts/seed.mjs
              ```

              All hosted commands pin the same ref with `--remote=<ref>` (CLI v3 form,
              replacing the older `--project-id <ref>` / `--linked` forms) so nothing
              can be aimed at the wrong project. `Out-File -Encoding utf8` avoids
              PowerShell `>` writing UTF-16, which corrupts generated TypeScript.
              `scripts/seed.mjs` must **never** run against production.

- [ ] Guarded suites pass with **0 failures and 0 skipped** against staging:
      `bun run check`, `bun run test:staging:rls`,
      `bun run test:staging:e2e` (with app running at `http://127.0.0.1:8080`),
      then `node scripts/cleanup-test-data.mjs`.
      Email OTP in staging E2E uses admin `generateLink` (`properties.email_otp`),
      not real email; append-only rows (`audit_logs`, `consent_records`) left by
      tests are ignored by design.

The guard in `scripts/env-guard.mjs` refuses any hosted URL unless its ref
matches `SUPABASE_PROJECT_REF_ALLOWED` and does not equal
`SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED`.

## 1) Launch auth mode (owner-confirmed)

`AUTH_MODE` is a **plain, non-secret** setting (not a secret key) that controls
server-side registration/login; `VITE_AUTH_MODE` is its public build-time
counterpart controlling matching UI copy. Both must be set to `email`. Launch
sign-in mode is **email**.

- `email` (launch default): email + 6-digit one-time code via Supabase
  `signInWithOtp`, no password to forget. Primary worldwide method; avoids paid
  international SMS. Phone remains a required form field with a country
  calling-code picker (E.164, no forced default country) but is **not**
  SMS-verified in email mode; admin contact check confirms it during approval.
  "Country of residence": Sierra Leone residents choose one of the 16 district
  chapters; everyone else is assigned `International (Diaspora)` (`INT`) with
  own chapter admins.
- `sms_otp`: real SMS one-time codes, kept working for later, not used at launch.
- `password`: secondary path for walk-in / no-email members (phone + temporary
  password issued by an admin, forced change on first sign-in).

Set both `AUTH_MODE=email` and `VITE_AUTH_MODE=email`.

## 2) Configure Supabase Auth (production Dashboard)

- [ ] **Authentication > Providers > Email**: enable Email provider and allow
      new users to sign up; 6-digit OTP codes with short expiry.
- [ ] **Authentication > MFA**: enable TOTP (`enroll_enabled` and
      `verify_enabled`). Admin second factor is an authenticator app (AAL2),
      not SMS/email.
- [ ] **Authentication > URL Configuration**: add
      `https://<your-domain>/auth` plus any required redirect URLs.
- [ ] **Authentication > Rate Limits**: keep enabled.
- [ ] **Authentication > Bot and Abuse Protection**: set Turnstile/CAPTCHA keys.
      The app fails closed in production when `TURNSTILE_SECRET_KEY` is missing.

### Email templates (edit BOTH Confirm signup and Magic Link)

- [ ] **Authentication > Email Templates**: edit **both** the **Confirm signup**
      and **Magic Link** templates to show `{{ .Token }}` and brand them
      "Duah Jaabi". Use subject `Your Duah Jaabi sign-in code` and this body in
      both templates:

```html
<h2>Duah Jaabi</h2>
<p>Your sign-in code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>This code expires soon. If you did not request it, you can ignore this message.</p>
<p>Do not share this code with anyone.</p>
```

Confirm `{{ .Token }}` renders 6 digits in **both** flows with a real test send
(not a magic-link-only template).

### Custom SMTP (Authentication > SMTP Settings)

The built-in Supabase mailer is **not acceptable for launch**: team-only
recipients, about **2 emails per hour**, and roughly **100 emails/day** on free
Supabase plans. The UI shows a friendly rate-limit message and the server
enforces per-IP/per-address throttles, but real delivery needs custom SMTP.

- [ ] **Option A — Gmail SMTP (testing and soft launch only)**: use a dedicated
      Gmail account (not a personal address), enable **2-Step Verification**,
      create an **App password** (server-only), host `smtp.gmail.com`, port
      `465`, username = the Gmail address, password = the app password, and
      **sender must equal the Gmail address**. Capacity is about **500 emails
      per day**. This is for testing/soft launch, **not long-term use** — a
      Resend verified domain is needed only for the final setup.
- [ ] **Option B — Resend (final setup, recommended with your own verified
      domain)**: host `smtp.resend.com`, port `465`, user `resend`, password =
      Resend API key (server-only), sender
      `no-reply@<your-verified-domain>`, name `Duah Jaabi`. Resend's free plan
      allows **100 emails per day and 3,000 per month**; a verified domain is
      required for the final production setup.
- [ ] **Option C — Brevo SMTP**: host `smtp-relay.brevo.com`, port `587`,
      username = Brevo account login, password = Brevo SMTP key (not account
      password), sender = verified sender, name `Duah Jaabi`.

### SMS OTP mode (`sms_otp`, later optional upgrade)

Enable **Authentication > Providers > Phone**, choose an SMS provider, set the
template (e.g. `Your Duah Jaabi verification code is {{ .Code }}`), keep TOTP
MFA enabled, confirm `+232` pricing/delivery and spend limits, test real Orange
and Africell numbers, and keep a fallback to `email` mode. Do not enable for
launch.

## 3) Bot protection (Cloudflare Turnstile)

- [ ] Create a Turnstile widget in Cloudflare.
- [ ] Set public site key as `VITE_TURNSTILE_SITE_KEY` (build-time/public).
- [ ] Set server secret as `TURNSTILE_SECRET_KEY` (server-only secret).
- [ ] Never set `TURNSTILE_DISABLED` in production (local dev only).

## 4) Production migrations (owner runs)

**Current production state:** the owner has already pushed migrations through
`20251228000000_global_registration_chapters.sql` to the production project.
The dry run below should therefore show **nothing pending** ("No migrations
found to be applied"). Only apply a push if new migrations were added after
`20251228000000` and the dry run lists them explicitly. Keep the separate
staging gate in section 0; do not treat production as a test target.

From the repo root (`C:\Duah_Jaabi`, PowerShell):

```powershell
npx supabase login
npx supabase link --project-ref abrizmzciamrwriqlwzv
npx supabase db push --remote=abrizmzciamrwriqlwzv --dry-run
# expected: nothing pending; only run the next command if dry-run lists new migrations
npx supabase db push --remote=abrizmzciamrwriqlwzv
```

Review the dry-run output before pushing. Regenerate types from the production
project and review the diff:

```powershell
npx supabase gen types typescript --remote=abrizmzciamrwriqlwzv | Out-File -Encoding utf8 src/integrations/supabase/types.ts
```

All hosted commands pin the same ref with `--remote=<ref>` (CLI v3 form,
replacing the older `--project-id <ref>` / `--linked` forms);
`Out-File -Encoding utf8` is the PowerShell-safe replacement for `>` (which
writes UTF-16 in Windows PowerShell 5.1). Do not place production URLs/keys in
`.env.local`; those commands use CLI auth.

## 5) Environment variables & secrets

Public (build-time; safe for client bundle; keep `.env` out of git):

- `VITE_SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY=<production publishable/anon key>`
- `VITE_AUTH_MODE=email`
- `VITE_TURNSTILE_SITE_KEY=<turnstile site key>`

Plain, non-secret configuration (must match; set as plain Cloudflare variables,
not secrets):

- `AUTH_MODE=email`
- `VITE_AUTH_MODE=email`

Server-only (NEVER in browser bundle, NEVER committed, Cloudflare secrets only):

- `SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=<production publishable/anon key>`
- `SUPABASE_SERVICE_ROLE_KEY=<rotated production service role key>`
- `CARD_SIGNING_KEY=<random secret>`
- `MEMBER_ENCRYPTION_KEY=<random secret>`
- `TURNSTILE_SECRET_KEY=<turnstile secret key>`

Generate each random secret once (run twice, once per key):

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**Back up `CARD_SIGNING_KEY` and `MEMBER_ENCRYPTION_KEY` securely.** Losing
`MEMBER_ENCRYPTION_KEY` makes encrypted private fields unrecoverable; losing
`CARD_SIGNING_KEY` invalidates existing card verification tokens.

**Rotate any production key that was ever pasted into chat or a terminal log**
before launch, and update the corresponding Cloudflare secret afterwards.

## 6) Storage buckets

Migrations define/policy-manage `member-photos` (private) and `paper-forms`
(private). After `db push --remote`, confirm in Supabase Dashboard > Storage
that both buckets exist and are private.

## 7) First super admin + TOTP (AAL2)

1. Sign in the first admin user with an email code.
2. In Supabase SQL editor, grant `super_admin` (chapter NULL), replacing UUID:

   ```sql
   insert into public.user_roles (user_id, role, chapter_id)
   values ('<USER_UUID>', 'super_admin', null);
   ```

3. Sign in at `/admin`, enroll an authenticator app (TOTP) on the Admin MFA
   gate, and confirm admin actions require AAL2 before any member data opens.

## 8) Netlify production deploy

`netlify.toml` overrides any TanStack Start UI build settings with
`command = "bun run build"` and `publish = "dist"`. `nitro.config.ts` uses the
`netlify` preset, which emits static files to `dist/` and the SSR + server-function
catch-all to `.netlify/functions-internal/server/server.mjs` (`path: "/*"`,
`preferStatic: true`, `nodeBundler: "none"`).

Set **public build-time variables** in Netlify (Site configuration >
Environment variables):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_AUTH_MODE=email`
- `VITE_TURNSTILE_SITE_KEY`

Set **server-only variables** in the same Netlify environment (never `VITE_`
prefixed, never committed):

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `AUTH_MODE=email` (plain non-secret variable, matching `VITE_AUTH_MODE`)
- `CARD_SIGNING_KEY`
- `MEMBER_ENCRYPTION_KEY`
- `TURNSTILE_SECRET_KEY` (required in production; the server fails closed with
  503 without it)

Note: Netlify Functions default to a 60 s synchronous limit and a 6 MB buffered
payload (~4.5 MB binary after Base64 encoding), which affects photo uploads.

- [ ] Trigger a deploy from `main` and confirm the build emits `dist/` plus the
      `server handler` Netlify Function (no `dist/client` publish error).
- [ ] Run `python scripts/probe-public.py --base-url <public-url>` (read-only
      SSR + hydration checks on public routes) and confirm 0 page errors.
- [ ] Confirm custom domain and TLS are active.
- [ ] Confirm no production keys exist in `.env.local`, git, client bundle, or
      logs on this machine.

## 9) Pre-launch production cleanliness check

Run these read-only queries in the **production** Supabase SQL editor before
opening public traffic. Expected result: **0 rows** for each query (the owner's
real super-admin account is the only pre-existing user).

```sql
-- 1) Demo/seed accounts (@example.com) and marked test users
select id, email, created_at, raw_user_meta_data
from auth.users
where email ilike '%@example.com'
   or raw_user_meta_data->>'test_marker' = 'duah-jaabi-test'
   or raw_user_meta_data ? 'test_run'
order by created_at;

-- 2) Roles attached to any demo/test account
select ur.user_id, ur.role, ur.chapter_id, u.email
from public.user_roles ur
left join auth.users u on u.id = ur.user_id
where u.email ilike '%@example.com'
   or u.raw_user_meta_data->>'test_marker' = 'duah-jaabi-test'
   or u.raw_user_meta_data ? 'test_run';

-- 3) Explicit test-marker check on auth.users
select id, email,
       raw_user_meta_data->>'test_marker' as test_marker,
       raw_user_meta_data->>'test_run' as test_run
from auth.users
where raw_user_meta_data->>'test_marker' = 'duah-jaabi-test';
```

- [ ] All queries return 0 rows; remove any demo/test accounts via Supabase
      Dashboard > Authentication > Users and re-check.
- [ ] `node scripts/seed.mjs` must **never** run against production (nor
      `cleanup-test-data.mjs` or the RLS/E2E suites). The env guard blocks the
      production ref; never override it.
- [ ] Append-only `audit_logs` and `consent_records` rows from any historical
      test activity cannot be deleted by design and are ignored.

## 10) Post-deploy smoke (real device, mobile data)

- [ ] Home loads on a real phone over mobile data.
- [ ] Registration works with email code (real email received), including a
      non-Sierra Leone calling code and country of residence →
      `International (Diaspora)` chapter.
- [ ] "I don't have an email" path works for a walk-in account (phone +
      temporary password, forced password change).
- [ ] Photo upload works on slow network; draft save works.
- [ ] Admin can sign in, enroll TOTP, and see admin data only after AAL2.
- [ ] Contact check + approve works; approval is blocked until contact checked.
- [ ] Admin password reset issues a one-time temp password and forces change on
      next sign-in.
- [ ] Walk-in registration creates a record and shows temp password once.
- [ ] Member card verify page shows only public fields; revoked card shows revoked.
- [ ] Offline card shows revocation warning; offline verification never shows a
      cached ACTIVE badge.
- [ ] No secrets appear in client bundle, logs, or git.

## 11) Owner sign-off (exact checks)

1. **Custom SMTP configured** (Dashboard > Authentication > Email > SMTP Settings):
   Gmail SMTP for testing/soft launch or Resend on your own verified domain for
   final setup; test send succeeds; provider shows accepted/delivered messages.
2. **Email OTP templates**: **both** Confirm signup and Magic Link show branded
   "Duah Jaabi" and render `{{ .Token }}` as a 6-digit code; no broken
   magic-link-only template.
3. **Auth settings**: Email provider enabled; OTP length 6 and short expiry;
   rate limits enabled; custom SMTP saved; TOTP MFA enabled
   (`enroll_enabled`, `verify_enabled`); Turnstile keys set and app refuses
   bot-check when missing; `AUTH_MODE=email` matches `VITE_AUTH_MODE=email`.
4. **Email deliverability**: SPF and DKIM pass for the sending domain; test
   code to a Gmail inbox and an Outlook inbox arrives in inbox (not spam) and
   works; review provider bounce/spam dashboard after first real sends.
5. **Migrations applied**: `npx supabase db push --remote=abrizmzciamrwriqlwzv --dry-run`
   shows nothing pending beyond `20251228000000`; only reviewed migrations
   applied.
6. **RLS and storage**: RLS enabled on every table; `member-photos` and
   `paper-forms` private; 16 Sierra Leone district chapters plus
   `International (Diaspora)` (`INT`) present.
7. **Staging gate green** (`bun run check`, `bun run test:staging:rls`,
   staging E2E) before production traffic.
8. **No demo or test accounts in production**: section 9 SQL returns 0 rows;
   `scripts/seed.mjs` was never run against production.
9. **Key rotation**: every production key ever pasted into chat or a terminal
   log has been rotated and Cloudflare secrets updated.
10. **Backup and recovery**: automated Supabase database backups/PITR enabled
    (per plan), restore procedure documented and tested against **staging**
    (never `supabase db reset --linked` on production), and an encrypted
    offsite copy of `CARD_SIGNING_KEY`, `MEMBER_ENCRYPTION_KEY`, SMTP and
    Turnstile credentials in a secure vault with a named recovery owner.
11. **Uptime monitoring**: external uptime checks on the home page, `/auth`,
    and a `/verify/<token>` smoke URL, with alerts routed to the owner;
    Cloudflare and Supabase status pages subscribed.
12. **Cloudflare rate-limit / WAF basics**: WAF managed ruleset enabled,
    rate-limiting rules on `/auth`, `/register`, and `/admin` (challenge or
    block abusive per-IP request bursts), Turnstile enabled, TLS/custom domain
    enforced, and no unrestricted admin endpoints.
13. **Legal sign-off**: owner/legal review and written approval of `/privacy`
    and `/terms` (data retention and deletion, consent wording, encrypted
    private fields, international membership, contact details) before public
    launch.

## 12) Optional / later

- SMS OTP (`sms_otp`) is a later optional upgrade (SMS provider, cost controls,
  real `+232` delivery tests).
- Real-device and hosted-auth verification remain owner responsibilities.
