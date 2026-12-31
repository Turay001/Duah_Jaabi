# Duah Jaabi - Hosted setup (owner steps)

This is the owner-run hosted setup guide. The agent must not run these commands.
Do not paste secrets into git, issues, or chat logs.

## 1) Local preflight (safe)

```sh
bunx tsc --noEmit
bun run test
bun run test:rls
npx supabase db reset
bun run build
```

`supabase db reset` is local Docker only. Confirm `.env` / `.env.local` point to
local Supabase (`127.0.0.1`/`localhost`) before running anything that touches a
database.

Local email OTPs are captured by the Supabase local mail viewer (not sent for real).
Run `npx supabase status` and open `MAILPIT_URL` (local SMTP web UI, default
`http://127.0.0.1:54324`) to read the 6-digit codes. `supabase/config.toml`
uses `[auth.email.template.magic_link]` with `{{ .Token }}` in
`supabase/templates/magic-link.html` so local GoTrue emails contain the numeric
code.

### Sending sign-in codes to real inboxes

Local Supabase captures all email in Mailpit by design. To send 6-digit codes to
the address a member enters, the owner points `.env` at the hosted Supabase
project (`VITE_SUPABASE_URL`, `SUPABASE_URL`, and the matching publishable keys)
and configures custom SMTP in the hosted Supabase Dashboard (section 3). The
app's dev-only local-mailbox notice and on-screen local code are automatically
disabled for any non-local Supabase URL. Never commit `.env` or SMTP credentials,
and do not put the hosted service role key in client-side variables.

## 2) Hosted Supabase migrations

```sh
npx supabase login
npx supabase link --project-ref abrizmzciamrwriqlwzv
npx supabase db push --dry-run
npx supabase db push
npx supabase gen types typescript --project-id abrizmzciamrwriqlwzv > src/integrations/supabase/types.ts
```

Review the dry-run output. Do not use `--include-all` unless you intend to apply
every pending migration.

## 3) Hosted Supabase Dashboard checks

- **Auth mode = email (launch default, primary worldwide):** Email provider enabled, 6-digit OTP template branded "Duah Jaabi" (shows `{{ .Token }}` as digits, not only a link), OTP expiry short, rate limits set. Avoids paid international SMS; public registration uses a country calling-code picker (E.164, no forced default country) and required "Country of residence": Sierra Leone residents choose one of the 16 district chapters, all other countries are assigned `International (Diaspora)` (`INT`).
- **Custom SMTP required:** built-in Supabase email is not acceptable for launch (team-only, ~2/hour; built-in free quota is roughly 100 emails/day per project). On rate limits the app shows a friendly "Too many requests" message and the server throttles per IP/address. Upgrade path: configure custom SMTP on your own verified domain (Resend: `smtp.resend.com`, port 465, user `resend`, password = API key; or Brevo: `smtp-relay.brevo.com`, port 587, user = account email, password = SMTP key), or upgrade your Supabase plan for higher built-in quota.
- **MFA:** TOTP enabled (used for admin AAL2).
- **URL config:** Site URL and Redirect URLs include production domain and `/auth` callback as needed.
- **Storage:** `member-photos` and `paper-forms` buckets exist and are private.
- **Rate limits / bot protection:** keep auth rate limits on; set Turnstile keys.
- **SMS OTP (later, optional):** only if you enable `sms_otp` mode. Requires real SMS provider, Sierra Leone (+232) delivery/cost checks, and spend limits.

## 4) Create first super admin

1. Sign up/sign in as the owner admin user with an email code.
2. In Supabase SQL editor (replace UUID):

```sql
insert into public.user_roles (user_id, role, chapter_id)
values ('<USER_UUID>', 'super_admin', null);
```

3. Sign in at `/admin`, enroll TOTP authenticator, confirm AAL2 gate.

## 5) Cloudflare / Wrangler

Set server-only secrets (values entered interactively; never commit):

```sh
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_PUBLISHABLE_KEY
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
wrangler secret put AUTH_MODE
wrangler secret put CARD_SIGNING_KEY
wrangler secret put MEMBER_ENCRYPTION_KEY
wrangler secret put TURNSTILE_SECRET_KEY
```

Public build vars (set in Cloudflare build environment / `.env` locally, not committed):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_AUTH_MODE` (`email` for launch)
- `VITE_TURNSTILE_SITE_KEY`

Deploy/preview:

```sh
npm run build
npm run deploy
```

(Use your normal Cloudflare/Wrangler flow; confirm preview before production.)

### Netlify

Builds on Netlify (`NETLIFY=true`) use Nitro's Netlify preset and publish `dist`; all other builds
target Cloudflare. Set the same server-only secrets and public build vars listed above in the
Netlify project's environment variables, then redeploy: `VITE_*` values are read at build time.
Without `TURNSTILE_SECRET_KEY` the site is designed to answer every page with
a 503 "This site isn't ready yet" placeholder; the missing setting is named in the function log.

## 6) Backup / recovery warnings

- Back up `CARD_SIGNING_KEY` and `MEMBER_ENCRYPTION_KEY` in a secure password manager/vault.
- Losing `MEMBER_ENCRYPTION_KEY` makes encrypted private profile fields unrecoverable.
- Losing `CARD_SIGNING_KEY` breaks existing card token verification.
- Do not rotate these keys without a planned migration/reissue strategy.

## 7) Hosted smoke checklist

- [ ] Register a member with email code (including a non-Sierra Leone calling code and country of residence -> `International (Diaspora)` chapter).
- [ ] Complete form, upload photo on mobile data, submit.
- [ ] Walk-in (no email) can sign in with phone + temp password and must change password.
- [ ] Admin AAL2 required before admin data loads.
- [ ] Contact-check then approve works.
- [ ] Admin password reset forces password change.
- [ ] Walk-in registration shows one-time temp password.
- [ ] Card verification URL shows only public fields.
- [ ] Revoked/suspended status behaves as expected.

## 8) Not verified by agent

- Real email delivery / SMTP provider deliverability (SPF/DKIM/inbox placement).
- Hosted Supabase email OTP behavior and templates.
- Cloudflare production deployment/domain/TLS.
- Real-device camera/photo upload behavior on low-end Android.
- Turnstile production behavior.
- SMS provider delivery/cost in Sierra Leone (only relevant if `sms_otp` enabled later).
