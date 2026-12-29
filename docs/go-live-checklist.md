# Duah Jaabi - Go-live checklist (owner actions)

This checklist covers owner-only steps. The agent must not run login, link, push,
or secret-setting commands. Never commit secrets, tokens, passwords, SMS
provider credentials, or `.env`.

Confirmed hosted project ref (owner-confirmed): `abrizmzciamrwriqlwzv`
(`https://abrizmzciamrwriqlwzv.supabase.co`).

> **Local vs hosted**: `supabase/config.toml` configures the local Docker stack
> only. Local test values are never pushed to hosted. `supabase db push` applies
> `supabase/migrations/` only; hosted Auth settings are configured in the
> Supabase Dashboard.

## 0) Launch auth mode (owner-confirmed)

`AUTH_MODE` controls registration/login on the server (and `VITE_AUTH_MODE`
controls the matching UI copy). Launch sign-in mode is **email**.

- `email` (launch default): email + 6-digit one-time code sent by email
  (Supabase `signInWithOtp` with email, no password to forget). This is the
  primary sign-in method worldwide and avoids paid international SMS. Sign-up
  and sign-in use the same flow. Phone number is still collected as a required
  form field with a country calling-code picker (E.164, no forced default
  country) but is NOT SMS-verified in email mode; admin contact check confirms
  it during approval. Registration asks for "Country of residence": residents
  of Sierra Leone choose one of the 16 district chapters; everyone else is
  assigned `International (Diaspora)` (`INT`) with own chapter admins.
- `sms_otp`: real SMS one-time codes. Kept working for later; not used at launch.
- `password`: kept as a secondary path for walk-in / no-email members only
  (phone number + temporary password issued by an admin, forced change on first sign-in).

Set the same value for `AUTH_MODE` and `VITE_AUTH_MODE` (`email` for launch).

## 1) Configure Supabase Auth (hosted Dashboard)

Do this before public testing.

### Email mode (`AUTH_MODE=email`, launch)
1. Supabase Dashboard > **Authentication > Providers > Email**.
   - Enable the Email provider and allow new users to sign up.
   - Use email OTP codes (6 digits). Set a short OTP expiry.
2. Supabase Dashboard > **Authentication > Email Templates**.
   - Update the Magic Link / OTP template to show the 6-digit code and brand it "Duah Jaabi".
   - Use this exact template body (paste into the template editor):

     Subject: `Your Duah Jaabi sign-in code`

     Body:
     ```
     <h2>Duah Jaabi</h2>
     <p>Your sign-in code is:</p>
     <p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
     <p>This code expires soon. If you did not request it, you can ignore this message.</p>
     <p>Do not share this code with anyone.</p>
     ```
   - `{{ .Token }}` must render the 6-digit code (not only a link). Confirm this with a real test send before launch.
3. Supabase Dashboard > **Authentication > SMTP Settings** (custom SMTP required).
   - The built-in Supabase email service is **not acceptable for launch**: it sends only to team members and allows only ~2 emails/hour. On free Supabase plans the built-in mailer is also capped at roughly **100 emails/day** per project.
   - The app shows a friendly "Too many requests. Please wait a few minutes and try again." message on rate limits, and the server enforces per-IP and per-address throttles before sending.
   - **Upgrade path**: configure custom SMTP (Resend or Brevo below) on your own verified domain, or upgrade the Supabase plan for higher built-in email quota. Custom SMTP is recommended for reliable delivery and branding. Set up custom SMTP on a domain you control.

   **Option A - Resend (recommended if you have a domain)**
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: your Resend API key (server-only secret)
   - Sender email: `no-reply@<your-verified-domain>` (must be on a domain verified in Resend)
   - Sender name: `Duah Jaabi`

   **Option B - Brevo SMTP**
   - Host: `smtp-relay.brevo.com`
   - Port: `587`
   - Username: your Brevo account email/login
   - Password: a Brevo SMTP key (not your account password)
   - Sender email: a verified sender on your domain/account
   - Sender name: `Duah Jaabi`

4. Supabase Dashboard > **Authentication > MFA**: enable **TOTP**
   (`enroll_enabled` and `verify_enabled`). Admin second factor uses an
   authenticator app (AAL2), not SMS/email.
5. Supabase Dashboard > **Authentication > URL Configuration**: add
   `https://<your-domain>/auth` and local dev URLs as needed.
6. Supabase Dashboard > **Authentication > Rate Limits**: keep rate limits enabled.
7. Supabase Dashboard > **Authentication > Bot and Abuse Protection**:
   - Set Turnstile/CAPTCHA keys.
   - The app also fails closed in production when `TURNSTILE_SECRET_KEY` is missing.

### SMS OTP mode (`AUTH_MODE=sms_otp`, later optional upgrade)
1. Supabase Dashboard > **Authentication > Providers > Phone**.
2. Enable the phone provider and choose an SMS sender/provider supported by
   Supabase. Enter provider credentials, set the SMS template (e.g.
   `Your Duah Jaabi verification code is {{ .Code }}`), confirm OTP length/expiry.
3. Keep TOTP MFA enabled for admins.
4. Confirm pricing/delivery for Sierra Leone (`+232`) before enabling. Set spend
   limits/alerts. Test real OTP delivery to at least one Orange and one Africell
   number before launch. Have a fallback plan to return to `email` mode.

## 2) Bot protection (Cloudflare Turnstile)

Turnstile is required for production (the app fails closed when missing).

1. Create a Turnstile widget in Cloudflare.
2. Set public site key as `VITE_TURNSTILE_SITE_KEY` (build-time/public).
3. Set server secret as `TURNSTILE_SECRET_KEY` (server-only secret).
4. Local development only: you may set `TURNSTILE_DISABLED=1` to bypass
   explicitly. Never set `TURNSTILE_DISABLED` in production.

## 3) Hosted Supabase migrations (owner runs)

From the repo root (`Duah_Jaba/`):

```sh
npx supabase login
npx supabase link --project-ref abrizmzciamrwriqlwzv
npx supabase db push --dry-run
npx supabase db push
```

Review the dry-run output before pushing. After schema push, regenerate types
from the hosted project and review the diff:

```sh
npx supabase gen types typescript --project-id abrizmzciamrwriqlwzv > src/integrations/supabase/types.ts
```

## 4) Environment variables

Public (build-time; safe to expose in client bundle; keep `.env` out of git):

- `VITE_SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY=<hosted publishable/anon key>`
- `VITE_AUTH_MODE=email`
- `VITE_TURNSTILE_SITE_KEY=<turnstile site key>`

Server-only (NEVER in browser bundle, NEVER committed):

- `SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=<hosted publishable/anon key>`
- `SUPABASE_SERVICE_ROLE_KEY=<hosted service role key>`
- `AUTH_MODE=email` (must match VITE_AUTH_MODE)
- `CARD_SIGNING_KEY=<random secret>`
- `MEMBER_ENCRYPTION_KEY=<random secret>`
- `TURNSTILE_SECRET_KEY=<turnstile secret key>`

Generate secrets (run twice, once per key):

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**Back up `CARD_SIGNING_KEY` and `MEMBER_ENCRYPTION_KEY` securely.** Losing
`MEMBER_ENCRYPTION_KEY` makes encrypted private fields unrecoverable; losing
`CARD_SIGNING_KEY` invalidates existing card verification tokens.

## 5) Storage buckets

Migrations define/policy-manage:

- `member-photos` (private)
- `paper-forms` (private)

After `db push`, confirm in Supabase Dashboard > Storage that both buckets exist
and are private.

## 6) First super admin + TOTP (AAL2)

1. Create/sign in the first admin user (email code).
2. In Supabase SQL editor, grant `super_admin` (chapter NULL). Replace UUID:
   ```sql
   insert into public.user_roles (user_id, role, chapter_id)
   values ('<USER_UUID>', 'super_admin', null);
   ```
3. Sign in as that admin and enroll an authenticator app (TOTP) on the Admin
   MFA gate (`/admin`).
4. Confirm admin actions require AAL2 before any member data opens.

## 7) Cloudflare production

Set server-only secrets with Wrangler (never in committed files):

```sh
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_PUBLISHABLE_KEY
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
wrangler secret put AUTH_MODE
wrangler secret put CARD_SIGNING_KEY
wrangler secret put MEMBER_ENCRYPTION_KEY
wrangler secret put TURNSTILE_SECRET_KEY
```

Deploy/preview using the normal project workflow (`npm run deploy` / Wrangler as
configured). Confirm the public build also has `VITE_*` values set.

## 8) Post-deploy smoke (real device)

- [ ] Home loads on a real phone over mobile data.
- [ ] Registration works with email code (real email received), including a non-Sierra Leone calling code and country of residence -> `International (Diaspora)` chapter.
- [ ] "I don't have an email" path works for a walk-in account (phone + temporary password, forced password change).
- [ ] Photo upload works on slow network; draft save works.
- [ ] Admin can sign in, enroll TOTP, and see admin data only after AAL2.
- [ ] Contact check + approve works; approval is blocked until contact checked.
- [ ] Admin password reset issues a one-time temp password and forces change on next sign-in.
- [ ] Walk-in registration creates a record and shows temp password once.
- [ ] Member card verify page shows only public fields; revoked card shows revoked.
- [ ] No secrets appear in client bundle, logs, or git.

## 9) Owner must verify (exact steps)

1. **Custom SMTP configured (Dashboard > Authentication > Email > SMTP Settings).**
   - Expected: "Sender email" is on a domain you control; test send succeeds.
   - Confirm the provider shows accepted/delivered messages.
2. **Email OTP template shows 6-digit code and is branded "Duah Jaabi".**
   - Expected: the received email contains the code `{{ .Token }}` (rendered as 6 digits), Duah Jaabi name, expiry note, and "do not share" warning. No broken magic-link-only template.
3. **Auth settings.**
   - Email provider enabled; OTP length 6 and expiry short; rate limits set; custom SMTP saved.
   - MFA (TOTP) enabled (`enroll_enabled` and `verify_enabled`).
   - Turnstile/CAPTCHA keys set; app refuses bot-check when missing in production.
4. **Email deliverability.**
   - SPF and DKIM pass for the sending domain/subdomain (check provider DNS instructions).
   - Send a test sign-in code to a Gmail inbox and an Outlook inbox; confirm it arrives in inbox (not spam) and the code works.
   - Check provider bounce/spam dashboard location and review after first real sends.
5. **Migrations applied to hosted DB.**
   - Run `npx supabase db push --dry-run` and paste/review the list. Apply only expected migrations.
6. **RLS and storage.**
   - RLS enabled on every table; `member-photos` and `paper-forms` buckets are private; 16 Sierra Leone district chapters plus `International (Diaspora)` (`INT`) are present.

## 10) Optional / later

- SMS OTP (`sms_otp`) is a later, optional upgrade (requires SMS provider, cost controls, and real +232 delivery tests).
- Real-device and hosted-auth verification remains an owner responsibility.
