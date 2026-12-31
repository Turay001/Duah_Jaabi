# Hosted Supabase setup (owner-only)

Owner-run steps. The agent must not run these commands. Do not paste secrets into git, issues, or chat logs.

This project uses **two hosted Supabase projects**: **staging** (developer workflow) and **production** (live). Production credentials must never exist on developer machines.

## Staging (developer workflow, no Docker)

1. Create a hosted Supabase **staging** project.
2. In staging Dashboard: enable Email provider + 6-digit OTP template, enable TOTP MFA, set Site URL / Redirect URLs for local dev and staging. Keep `member-photos` and `paper-forms` buckets private.
3. Fill `.env.local` on the dev machine (gitignored, names in `.env.example`):
   - `VITE_SUPABASE_URL` / `SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_PROJECT_REF_ALLOWED=<staging-ref>`
   - `SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED=<production-ref>`
   - `CARD_SIGNING_KEY`, `MEMBER_ENCRYPTION_KEY` (random staging values)
4. Link CLI to **staging** and push migrations (owner only):

```sh
npx supabase link --project-ref <staging-ref>
npx supabase db push --dry-run
npx supabase db push
npx supabase gen types typescript --project-id <staging-ref> > src/integrations/supabase/types.ts
```

5. Seed staging demo data (after `.env.local` is filled):

```sh
node scripts/seed.mjs
```

## Production (owner-only, separate credentials)

Production uses its own Supabase project and Cloudflare secrets. Never store production keys in `.env.local` on this machine.

```sh
npx supabase link --project-ref <production-ref>
npx supabase db push --dry-run
npx supabase db push
npx supabase gen types typescript --project-id <production-ref> > src/integrations/supabase/types.ts
```

Configure production Dashboard: custom SMTP (required for real email delivery), branded "Duah Jaabi" 6-digit OTP template (`{{ .Token }}`), TOTP MFA, redirect URLs, private storage buckets, auth rate limits, Turnstile.

## First super admin (staging or production)

1. Sign up/sign in as the owner admin user with an email code.
2. In Supabase SQL editor (replace UUID):

```sql
insert into public.user_roles (user_id, role, chapter_id)
values ('<USER_UUID>', 'super_admin', null);
```

3. Sign in at `/admin`, enroll TOTP authenticator, confirm AAL2 gate.

## Netlify (production)

`netlify.toml` sets `command = "bun run build"` and `publish = "dist"`;
`nitro.config.ts` uses the `netlify` preset for SSR + server functions.

Set server-only variables in Netlify Site configuration > Environment variables
(values entered in the UI/CLI; never commit, never `VITE_` prefixed):

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `AUTH_MODE=email` (plain, non-secret)
- `CARD_SIGNING_KEY`
- `MEMBER_ENCRYPTION_KEY`
- `TURNSTILE_SECRET_KEY` (required; production fails closed with 503 without it)

Public build vars:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_AUTH_MODE` (`email` for launch)
- `VITE_TURNSTILE_SITE_KEY`

## Safety notes

- `supabase db reset --linked` is forbidden (wipes hosted DB).
- Seed/test/cleanup scripts refuse non-staging hosted refs.
- Back up `CARD_SIGNING_KEY` and `MEMBER_ENCRYPTION_KEY` in a secure vault.
- Losing `MEMBER_ENCRYPTION_KEY` makes encrypted private profile fields unrecoverable.
- Losing `CARD_SIGNING_KEY` breaks existing card token verification.

## Manual checks (owner)

- Real email delivery / SMTP provider deliverability (SPF/DKIM/inbox placement).
- Hosted Supabase email OTP behavior and templates.
- Netlify production deployment/domain/TLS.
- Real-device camera/photo upload behavior on low-end Android.
- Turnstile production behavior.
- SMS provider delivery/cost in Sierra Leone (only relevant if `sms_otp` enabled later).
