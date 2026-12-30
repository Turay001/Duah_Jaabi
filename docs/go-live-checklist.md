# Duah Jaabi — Production go-live checklist (owner actions)

Owner-only checklist for launching Milestone 1. The agent must **not** run
`supabase login`, `supabase link`, `supabase db push`, secret-setting commands,
or any command against hosted Supabase. Never commit secrets, tokens, passwords,
SMS provider credentials, or `.env`.

Owner-confirmed **production** project ref: `abrizmzciamrwriqlwzv`
(`https://abrizmzciamrwriqlwzv.supabase.co`). Treat this ref as **blocked** for
local test/seed/cleanup scripts; production keys must exist only in Cloudflare
secrets and the Supabase Dashboard, never in `.env.local` on a developer machine.

> Pasted production credentials must not be reused from chat logs. Rotate the
> production secret/service-role keys in the Supabase Dashboard before go-live
> and enter them only into Cloudflare secrets. Never paste keys into the repo,
> issues, or chat.

> **Local vs hosted**: `supabase/config.toml` configures the optional local
> Docker stack only. Local test values are never pushed to hosted.
> `supabase db push` applies `supabase/migrations/` only; hosted Auth settings
> are configured in the Supabase Dashboard. Never run `supabase db reset --linked`.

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
- [ ] Owner runs (against **staging** only):
      `npx supabase link --project-ref <staging-ref>`,
      `npx supabase db push --dry-run`, `npx supabase db push`,
      `npx supabase gen types typescript --project-id <staging-ref> > src/integrations/supabase/types.ts`,
      `node scripts/seed.mjs`.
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

`AUTH_MODE` controls server-side registration/login; `VITE_AUTH_MODE` controls
matching UI copy. Launch sign-in mode is **email**.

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
- [ ] **Authentication > Email Templates**: update the Magic Link / OTP template
      to show the 6-digit code and brand it "Duah Jaabi". Subject:
      `Your Duah Jaabi sign-in code`. Body:

      ```html
          <h2>Duah Jaabi</h2>
          <p>Your sign-in code is:</p>
          <p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
          <p>This code expires soon. If you did not request it, you can ignore this message.</p>
          <p>Do not share this code with anyone.</p>
          ```

          Confirm `{{ .Token }}` renders 6 digits with a real test send (not a
          magic-link-only template).

- [ ] **Authentication > SMTP Settings**: configure custom SMTP on a domain you
      control. The built-in Supabase mailer is **not acceptable for launch**
      (team-only recipients, ~2 emails/hour, ~100 emails/day on free plans).
      The UI shows a friendly rate-limit message and the server enforces
      per-IP/per-address throttles, but real delivery needs custom SMTP.

      **Option A — Resend (recommended with a verified domain)**: host
          `smtp.resend.com`, port `465`, user `resend`, password = Resend API key
          (server-only), sender `no-reply@<your-verified-domain>`, name
          `Duah Jaabi`.

          **Option B — Brevo SMTP**: host `smtp-relay.brevo.com`, port `587`,
          username = Brevo account login, password = Brevo SMTP key (not account
          password), sender = verified sender, name `Duah Jaabi`.

- [ ] **Authentication > MFA**: enable TOTP (`enroll_enabled` and
      `verify_enabled`). Admin second factor is an authenticator app (AAL2),
      not SMS/email.
- [ ] **Authentication > URL Configuration**: add
      `https://<your-domain>/auth` plus any required redirect URLs.
- [ ] **Authentication > Rate Limits**: keep enabled.
- [ ] **Authentication > Bot and Abuse Protection**: set Turnstile/CAPTCHA keys.
      The app fails closed in production when `TURNSTILE_SECRET_KEY` is missing.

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

From the repo root (`C:\Duah_Jaabi`):

```sh
npx supabase login
npx supabase link --project-ref abrizmzciamrwriqlwzv
npx supabase db push --dry-run
# review the dry-run output: only expected migrations
npx supabase db push
```

Review the dry-run output before pushing. After schema push, regenerate types
from the production project and review the diff:

```sh
npx supabase gen types typescript --project-id abrizmzciamrwriqlwzv > src/integrations/supabase/types.ts
```

Do not place production URLs/keys in `.env.local`; those commands use CLI auth.

## 5) Environment variables & secrets

Public (build-time; safe for client bundle; keep `.env` out of git):

- `VITE_SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY=<production publishable/anon key>`
- `VITE_AUTH_MODE=email`
- `VITE_TURNSTILE_SITE_KEY=<turnstile site key>`

Server-only (NEVER in browser bundle, NEVER committed, Cloudflare secrets only):

- `SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=<production publishable/anon key>`
- `SUPABASE_SERVICE_ROLE_KEY=<rotated production service role key>`
- `AUTH_MODE=email` (must match `VITE_AUTH_MODE`)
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

## 6) Storage buckets

Migrations define/policy-manage `member-photos` (private) and `paper-forms`
(private). After `db push`, confirm in Supabase Dashboard > Storage that both
buckets exist and are private.

## 7) First super admin + TOTP (AAL2)

1. Sign in the first admin user with an email code.
2. In Supabase SQL editor, grant `super_admin` (chapter NULL), replacing UUID:

   ```sql
   insert into public.user_roles (user_id, role, chapter_id)
   values ('<USER_UUID>', 'super_admin', null);
   ```

3. Sign in at `/admin`, enroll an authenticator app (TOTP) on the Admin MFA
   gate, and confirm admin actions require AAL2 before any member data opens.

## 8) Cloudflare production deploy

Set server-only secrets interactively with Wrangler (never in committed files):

```sh
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_PUBLISHABLE_KEY
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
wrangler secret put AUTH_MODE
wrangler secret put CARD_SIGNING_KEY
wrangler secret put MEMBER_ENCRYPTION_KEY
wrangler secret put TURNSTILE_SECRET_KEY
```

- [ ] Deploy/preview using the project's normal workflow (`npm run deploy` /
      Wrangler as configured) and confirm the public build has the `VITE_*`
      values set.
- [ ] Confirm custom domain and TLS are active.
- [ ] Confirm no production keys exist in `.env.local`, git, client bundle, or
      logs on this machine.

## 9) Post-deploy smoke (real device, mobile data)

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

## 10) Owner sign-off (exact checks)

1. **Custom SMTP configured** (Dashboard > Authentication > Email > SMTP Settings):
   sender email on a domain you control; test send succeeds; provider shows
   accepted/delivered messages.
2. **Email OTP template** shows branded "Duah Jaabi" and renders `{{ .Token }}`
   as a 6-digit code; no broken magic-link-only template.
3. **Auth settings**: Email provider enabled; OTP length 6 and short expiry;
   rate limits enabled; custom SMTP saved; TOTP MFA enabled
   (`enroll_enabled`, `verify_enabled`); Turnstile keys set and app refuses
   bot-check when missing.
4. **Email deliverability**: SPF and DKIM pass for the sending domain; test
   code to a Gmail inbox and an Outlook inbox arrives in inbox (not spam) and
   works; review provider bounce/spam dashboard after first real sends.
5. **Migrations applied**: `npx supabase db push --dry-run` reviewed; only
   expected migrations applied.
6. **RLS and storage**: RLS enabled on every table; `member-photos` and
   `paper-forms` private; 16 Sierra Leone district chapters plus
   `International (Diaspora)` (`INT`) present.
7. **Staging gate green** (`bun run check`, `bun run test:staging:rls`,
   staging E2E) before production traffic.

## 11) Optional / later

- SMS OTP (`sms_otp`) is a later optional upgrade (SMS provider, cost controls,
  real `+232` delivery tests).
- Real-device and hosted-auth verification remain owner responsibilities.
