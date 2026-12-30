# Hosted staging workflow (no Docker)

Local development uses a hosted **staging** Supabase project. Docker and local Supabase are optional and not required.

## Rules

- Never run `supabase login`, `supabase link`, or `supabase db push`.
- Never create or change hosted Supabase projects.
- Never use production credentials. Production keys must never exist on this machine.
- Never run `supabase db reset --linked` or any command that wipes a hosted database.
- Never edit an applied migration. Add a new migration instead.
- Staging credentials live only in `.env.local` (gitignored). `.env.example` contains names only.

## Owner setup (one-time / when needed)

1. Create a hosted Supabase **staging** project (separate from production).
2. In Supabase Dashboard (staging): enable Email OTP auth, enable TOTP MFA, configure redirect URLs for local dev (`http://127.0.0.1:8080`, `http://localhost:8080`) and the staging app URL as needed. Keep storage buckets private (`member-photos`, `paper-forms`).
3. Fill `.env.local` with staging values (names only in repo):
   - `VITE_SUPABASE_URL` / `SUPABASE_URL` = `https://<staging-ref>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_PUBLISHABLE_KEY` = staging publishable key
   - `SUPABASE_SERVICE_ROLE_KEY` = staging service role key (server-only; never in browser vars)
   - `SUPABASE_PROJECT_REF_ALLOWED` = staging project ref
   - `SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED` = production project ref (guard only; blocks accidental use)
   - `CARD_SIGNING_KEY`, `MEMBER_ENCRYPTION_KEY` = random secrets for staging
   - `AUTH_MODE=email`, `VITE_AUTH_MODE=email`, `TURNSTILE_DISABLED=1` for local dev
4. Link the Supabase CLI to the **staging** project (owner only):

   ```sh
   npx supabase link --project-ref <staging-ref>
   ```

5. Push migrations to staging (owner only):

   ```sh
   npx supabase db push --dry-run
   npx supabase db push
   ```

6. Regenerate types from staging schema (owner only):

   ```sh
   npx supabase gen types typescript --project-id <staging-ref> > src/integrations/supabase/types.ts
   ```

7. Seed staging demo data (only after `.env.local` points to staging and guard vars are set):

   ```sh
   node scripts/seed.mjs
   ```

## Environment guard

`scripts/seed.mjs`, `scripts/cleanup-test-data.mjs`, `src/test/setup.ts`, and the RLS test suite refuse to run against a hosted project unless:

- the SUPABASE URL host resolves to a `<ref>.supabase.co` project ref,
- that ref equals `SUPABASE_PROJECT_REF_ALLOWED`,
- and that ref does **not** equal `SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED`.

Local Supabase URLs (`127.0.0.1` / `localhost`) are allowed for the optional Docker workflow and CI.

The dev OTP helper / Mailpit notice / on-screen local code is disabled unless the app is running in dev against a local Supabase URL.

## Developer commands (no Docker)

```sh
bun install
cp .env.example .env.local   # owner fills staging values
bun run dev                  # app at http://127.0.0.1:8080
bun run check                # quick loop: typecheck + unit tests (no DB)
```

## Staging test suites (separate, run once at the end)

These require `.env.local` filled with staging values and `SUPABASE_PROJECT_REF_ALLOWED`.

```sh
bun run test:staging:rls     # RLS/access-rule suite against staging (real sign-in + TOTP)
node scripts/cleanup-test-data.mjs   # remove leftover marked test users
```

Browser E2E (email mode) against staging:

```sh
bun run build
bun run preview &            # or run dev server
python tests/e2e/local_flow.py --staging --auth-mode email --app-url http://127.0.0.1:8080
```

Notes:
- Staging suites create test users via the admin API with a `test_marker`/`test_run` metadata marker and clean up after themselves. Run `node scripts/cleanup-test-data.mjs` to remove leftovers.
- Email OTP codes in tests are obtained via `auth.admin.generateLink({ type: "magiclink", email })` (`properties.email_otp`) and are **not** sent by email. This avoids consuming email quota.
- SMS OTP mode is **NOT VERIFIED** on staging (no SMS provider configured). SMS unit tests still run in `bun run check`.
- Append-only tables (`audit_logs`, `consent_records`) cannot be deleted by design. Test rows remain identifiable by the test user IDs / run marker and should be ignored.

## What stays local-only / CI

The "database from scratch" check (apply migrations from empty, reset, seed) runs in CI on GitHub runners with Docker/local Supabase. CI also runs typecheck, unit tests, RLS suite, build, performance budget, and Playwright browser flows.

## Optional local Docker workflow

If you have Docker, the old local stack still works:

```sh
npx supabase start
npx supabase db reset
node scripts/seed.mjs
```

This is optional and not required for normal development.