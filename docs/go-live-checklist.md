# Duah Jaabi - Go-live checklist (owner actions)

This checklist covers owner-only steps. The agent must not run login, link, push,
or secret-setting commands. Never commit secrets, tokens, passwords, SMS
provider credentials, or `.env`.

Confirmed hosted project ref (owner-confirmed): `abrizmzciamrwriqlwzv`
(`https://abrizmzciamrwriqlwzv.supabase.co`).

> **Local vs hosted**: `supabase/config.toml` configures the local Docker stack
> only. `test_otp` numbers, local MFA/Turnstile placeholders, and local-only
> values are never pushed to hosted. `supabase db push` applies
> `supabase/migrations/` only; hosted Auth settings are configured in the
> Supabase Dashboard.

## 0) Choose launch auth mode (owner decision)

`AUTH_MODE` controls registration/login on the server (and `VITE_AUTH_MODE`
controls the matching UI copy):

- `password` (launch default): phone number + password. No SMS provider needed.
  Use this when you want the lowest launch cost and least SMS dependency.
- `sms_otp`: real SMS one-time codes. Use this only after a working SMS sender
  is configured and tested with real Sierra Leone numbers.

Set the same value for `AUTH_MODE` and `VITE_AUTH_MODE`.

## 1) Configure Supabase Auth (hosted Dashboard)

Do this before public testing.

### Password mode (`AUTH_MODE=password`)
1. Supabase Dashboard > **Authentication > Providers > Phone**.
   - Confirm phone signups are enabled.
   - Confirm the project accepts phone + password sign-in for your chosen setup.
   - **Hosted caveat (not verified by the agent):** some Supabase Phone setups
     still expect an SMS provider for phone flows. Verify on the hosted project
     that password sign-up/sign-in works without an SMS provider before launch.
     If hosted requires SMS for phone identity, either switch to `sms_otp` or
     make an owner-approved auth change.
2. Supabase Dashboard > **Authentication > MFA**: enable **TOTP**
   (`enroll_enabled` and `verify_enabled`). Admin second factor uses an
   authenticator app (AAL2), not SMS.

### SMS OTP mode (`AUTH_MODE=sms_otp`)
1. Supabase Dashboard > **Authentication > Providers > Phone**.
2. Enable the phone provider and choose your SMS sender/provider supported by
   Supabase (for example Twilio, Twilio Verify, or another supported provider).
   - Enter the provider credentials from the provider dashboard.
   - Set the SMS template, e.g. `Your Duah Jaabi verification code is {{ .Code }}`.
   - Confirm phone signups are allowed and OTP length/expiry are sensible.
3. Supabase Dashboard > **Authentication > MFA**: enable **TOTP**.
4. Supabase Dashboard > **Authentication > URL Configuration**: add
   `https://<your-domain>/auth` and local dev URLs as needed.
5. Review Authentication > Rate Limits.

### Sierra Leone SMS cost/capacity warning (owner action)
- Before choosing `sms_otp`, confirm pricing and delivery for Sierra Leone
  (`+232`) with the SMS provider you select. Costs and sender-ID rules vary.
- Set provider spend limits / alerts. SMS OTP abuse can create cost quickly.
- Keep Supabase/Auth rate limits enabled and keep app Turnstile/throttles on.
- Test real OTP delivery to at least one Orange and one Africell (or your real
  member carriers) before launch.
- Have a fallback plan: switch launch to `AUTH_MODE=password` if SMS delivery is
  unreliable or too expensive.

## 2) Bot protection (Cloudflare Turnstile)

Turnstile is optional but recommended for public registration/login.

1. Create a Turnstile widget in Cloudflare.
2. Set public site key as `VITE_TURNSTILE_SITE_KEY` (build-time/public).
3. Set server secret as `TURNSTILE_SECRET_KEY` (server-only secret).
4. If the secret is not set, the app skips server-side Turnstile verification
   (local dev convenience). For production, set the secret.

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
- `VITE_AUTH_MODE=password` (or `sms_otp`)
- `VITE_TURNSTILE_SITE_KEY=<turnstile site key>` (optional but recommended)

Server-only (NEVER in browser bundle, NEVER committed):

- `SUPABASE_URL=https://abrizmzciamrwriqlwzv.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=<hosted publishable/anon key>`
- `SUPABASE_SERVICE_ROLE_KEY=<hosted service role key>`
- `AUTH_MODE=password` (or `sms_otp`, must match VITE_AUTH_MODE)
- `CARD_SIGNING_KEY=<random secret>`
- `MEMBER_ENCRYPTION_KEY=<random secret>`
- `TURNSTILE_SECRET_KEY=<turnstile secret key>` (recommended)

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

1. Create/sign in the first admin user (phone+password or OTP depending on mode).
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
- [ ] Registration works in the chosen auth mode.
- [ ] Password mode: wrong password shows friendly error; temporary admin-issued password forces a password change.
- [ ] SMS mode (if enabled): real `+232` OTP arrives and verifies.
- [ ] Photo upload works on slow network; draft save works.
- [ ] Admin can sign in, enroll TOTP, and see admin data only after AAL2.
- [ ] Contact check + approve works; approval is blocked until contact checked.
- [ ] Admin password reset issues a one-time temp password and forces change on next sign-in.
- [ ] Walk-in registration creates a record and shows temp password once (password mode).
- [ ] Member card verify page shows only public fields; revoked card shows revoked.
- [ ] No secrets appear in client bundle, logs, or git.

## 9) Optional / later

- Resend SMTP for email can be added later; it is not required for phone/password launch.
- Real-device and hosted-auth verification remains an owner responsibility.
