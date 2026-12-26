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

- **Auth mode = password (default):** Phone provider/signups configured so
  phone+password works. Confirm on hosted project before launch.
- **Auth mode = sms_otp:** Phone provider enabled with a real SMS provider,
  template set, rate limits set, and real +232 OTP tested.
- **MFA:** TOTP enabled (used for admin AAL2). 
- **URL config:** Site URL and Redirect URLs include production domain and
  `/auth` callback as needed.
- **Storage:** `member-photos` and `paper-forms` buckets exist and are private.
- **Rate limits:** keep auth/rate limits on.

## 4) Create first super admin

1. Sign up/sign in as the owner admin user.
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
- `VITE_AUTH_MODE` (`password` or `sms_otp`)
- `VITE_TURNSTILE_SITE_KEY` (optional)

Deploy/preview:

```sh
npm run build
npm run deploy
```

(Use your normal Cloudflare/Wrangler flow; confirm preview before production.)

## 6) Backup / recovery warnings

- Back up `CARD_SIGNING_KEY` and `MEMBER_ENCRYPTION_KEY` in a secure password manager/vault.
- Losing `MEMBER_ENCRYPTION_KEY` makes encrypted private profile fields unrecoverable.
- Losing `CARD_SIGNING_KEY` breaks existing card token verification.
- Do not rotate these keys without a planned migration/reissue strategy.

## 7) Hosted smoke checklist

- [ ] Register a member (password mode) or verify OTP (sms_otp mode).
- [ ] Complete form, upload photo on mobile data, submit.
- [ ] Admin AAL2 required before admin data loads.
- [ ] Contact-check then approve works.
- [ ] Admin password reset forces password change.
- [ ] Walk-in registration (password mode) shows one-time temp password.
- [ ] Card verification URL shows only public fields.
- [ ] Revoked/suspended status behaves as expected.

## 8) Not verified by agent

- Real SMS provider delivery/cost in Sierra Leone.
- Hosted Supabase phone+password behavior.
- Cloudflare production deployment/domain/TLS.
- Real-device camera/photo upload behavior on low-end Android.
- Turnstile production behavior.
