# Duah Jaabi — Milestone 1

Low-bandwidth, mobile-first membership platform for the Fullah community
association, rooted in Sierra Leone and open to members worldwide. Milestone 1 covers verified digital membership,
chapter-based review, a verifiable offline-capable membership card, and
privacy-controlled optional profile data. The milestone target is 1,000 verified
active members in 12 months.

Built with TanStack Start, TanStack Router, TanStack Query, React 19, Tailwind 4,
shadcn/Radix primitives, plain Supabase (Postgres/Auth/Storage), `vite-plugin-pwa`,
Vitest + jsdom and Playwright. Target runtime: Netlify Functions (Nitro).

## What is included

- **Public pages**: `/` (live verified member count), `/about`, `/privacy`,
  `/terms`, `/login`, `/register`.
- **Registration (public `/register` and member "Complete your profile")**:
  primary worldwide sign-in uses email + 6-digit one-time code
  (`AUTH_MODE=email`), avoiding paid international SMS; `sms_otp` remains
  supported for a later upgrade. Phone is required via a country calling-code
  picker and stored in E.164 (no forced default country; lightweight
  digit/length validation). Required searchable "Country of residence": Sierra
  Leone residents choose one of the 16 district chapters; residents of all
  other countries join `International (Diaspora)` (`INT`) with their own admins.
  Step-by-step details with saved draft, passport photo compression to WebP,
  signed declaration with typed full name, terms/privacy opt-ins, and guardian
  consent for under-18s. Admin sign-in, `/admin`, and admin walk-in are
  unchanged (`+232` default, chapter-scoped AAL2).
- **Contact check**: chapter admin records phone/message contact confirmation
  before approval (or logs an explicit override reason).
- **Walk-in paper-form enrollment** (`/admin/walk-in`): chapter admin creates the
  member account after AAL2, uploads the passport photo and signed paper form,
  and records the paper form number/date; shows a one-time temporary password,
  forces a password change on first sign-in, and allows adding/verifying a real
  email later (`sms_otp` mode uses the same phone for OTP sign-in).
- **Chapter administration** (`/admin`): TOTP (AAL2) gate, approval queue,
  reject with a reason shown to the member, membership ID issuance, fee
  recording, suspend/reinstate/revoke, chapter branch-code editing, growth
  stats and append-only recent activity. Super admins can also create
  country/city chapters via the audited `create_chapter` RPC without code changes.
- **Member dashboard** (`/dashboard`): status, digital card with QR verification
  link, PNG card download, print view, data export, deletion request, and
  optional encrypted profile (`/profile`, sections A–F).
- **Public verification** (`/verify/<token>`): HMAC-signed token, hashed at
  rest; shows only allowed public fields and status; `no-store`, `noindex` and
  `X-Robots-Tag: noindex`.
- **Offline support**: service worker precaches only the shared shell; a
  public-only local card snapshot keeps the card viewable offline with an
  explicit revocation warning. Offline verification refuses to show a cached
  ACTIVE badge; online verification is authoritative.
- **Internationalization**: English source strings are translation keys in
  `src/lib/i18n`. Locale dictionaries (`kri`, `ff`, `fr`) are lazy-loaded from
  the topline language switcher; unreviewed strings stay in English rather than
  publishing unchecked community-language translations. `kri` and `ff` are
  identity placeholders today, and `fr` falls back to English. A visible
  language switch is available on `/register`.
- **Data saver**: toggle in the topline reduces decorative imagery.

## Architecture and privacy model

- Schema, RLS policies, storage policies and RPCs are plain Supabase migrations
  in `supabase/migrations/`. `supabase/config.toml` configures the **local**
  Supabase stack only; hosted auth (SMS/TOTP) is configured in the Supabase
  Dashboard.
- Roles are stored separately from profiles in `user_roles`. RLS policies and
  `can_admin(chapter_id)` require chapter scope plus `aal2`; status transitions
  go through database RPCs only, never direct client writes.
- Private details (tribe/clan, family, next of kin, place of birth, residential
  address) are AES-GCM encrypted server-side with `MEMBER_ENCRYPTION_KEY` and
  stored only in `profiles.private_encrypted`. They never appear in directories,
  public verification, offline snapshots or admin column lists. Own data export
  decrypts them for the member only.
- Card tokens are HMAC-SHA256 signatures using `CARD_SIGNING_KEY` with
  constant-time comparison; only their SHA-256 hashes are persisted.
- Audit log and consent records are append-only (triggers).
- All private routes and verification results set `Cache-Control: private,
no-store` or `no-store`. Member caches are cleared on sign-out.
- Security controls and follow-ups are documented in `docs/security-review.md`;
  the paper-form field mapping is in `docs/form-field-map.md`.

## Run locally (hosted staging, no Docker)

Local development uses a hosted **staging** Supabase project. Docker/local Supabase is optional (see below).

Requirements: [Bun](https://bun.sh), Python 3.12+ with Playwright for browser E2E (`python -m playwright install chromium`).

```sh
bun install
cp .env.example .env.local   # owner fills STAGING values (see docs/staging.md)
bun run dev                  # http://127.0.0.1:8080
```

On Windows PowerShell: `$env:PORT=8090; bun run dev` (or `npm run dev`).

The owner creates the staging project, fills `.env.local`, links the CLI to staging, and pushes migrations. The agent does not run `supabase login/link/db push` and never uses production credentials. See [`docs/staging.md`](docs/staging.md) and [`docs/hosted-setup.md`](docs/hosted-setup.md).

When `.env.local` points to a hosted Supabase URL, the dev OTP helper / Mailpit notice / on-screen local code is disabled automatically. Email OTPs are sent by the staging project's configured email provider (real delivery is a manual owner check).

### Quick check (no Docker, seconds)

```sh
bun run check                # typecheck + unit tests only
```

### Staging suites (separate, run once at the end)

Requires `.env.local` filled with staging values and `SUPABASE_PROJECT_REF_ALLOWED`:

```sh
bun run test:staging:rls     # access-rule suite against staging (real sign-in + TOTP)
node scripts/seed.mjs        # seed staging demo data (guarded; staging only)
node scripts/cleanup-test-data.mjs  # remove leftover marked test users
python tests/e2e/local_flow.py --staging --auth-mode email --app-url http://127.0.0.1:8080
```

SMS OTP browser flow is **NOT VERIFIED** on staging (no SMS provider). SMS unit tests run in `bun run check`.

### Optional local Docker workflow

If you have Docker Desktop and the Supabase CLI, the local stack still works:

```sh
npx supabase start
npx supabase db reset
node scripts/seed.mjs
bun run dev
```

Local email OTP codes go to Mailpit at `http://127.0.0.1:54324`; local `sms_otp` test code is `123456` (see `supabase/config.toml`). Local Docker commands are not required for normal development.

### CI checks

```sh
bunx tsc --noEmit
bun run test                          # Vitest unit tests
bun run test:rls                      # access-rule tests (local Supabase in CI; staging when configured)
bun run build                         # client + SSR + Nitro Netlify build
python scripts/perf-budget.py         # Moto G4 / Fast 3G measured budget
python tests/e2e/local_flow.py        # real local Supabase Playwright E2E (360px)
```

`.github/workflows/ci.yml` starts local Supabase (Docker on GitHub runners), applies migrations from empty, seeds, and runs typecheck, unit tests, the RLS suite, build, performance budget and the real Playwright E2E on every push and PR. `bun run preview` serves `dist/` plus the generated Netlify function handler (SSR + server functions); the perf script serves `dist/` with gzip and proxies SSR to `scripts/serve-netlify-function.mjs`.

## Performance budget (CI-enforced)

Measured with `python scripts/perf-budget.py` against the production build
(`dist/` + `.netlify/functions-internal/server/server.mjs`) in Chromium emulating Moto G4,
Fast 3G (1.6 Mbps down, 150 ms RTT) and 4× CPU throttling, cache disabled,
360px viewport:

- Home (`/`) ≤ 120 KB first-load transfer.
- Other routes ≤ 150 KB first-load transfer.
- < 70 KB compressed JS per route.
- LCP < 3 s.
- No web fonts, WebP content images, no `og:image`/`twitter:image` tags.

CI fails on any overage. Locale dictionaries, QR code generation, zod
validation, photo compression, registration steps 2–4 and the Supabase auth
SDK are lazy-loaded and excluded from the initial shell and SW precache.

## Deploy (live Supabase + Netlify)

Owner-only steps, including custom SMTP, branded email OTP template, migrations,
secrets and verification, are in [`docs/go-live-checklist.md`](docs/go-live-checklist.md).

1. Configure custom SMTP and the branded 6-digit email OTP template in the hosted
   Supabase Dashboard (the built-in email service is not sufficient for launch)
   for primary worldwide email sign-in, and enable TOTP MFA. SMS OTP
   (`sms_otp`) is kept for a later upgrade.
2. Link and push `supabase/migrations/` to the hosted project; regenerate
   `src/integrations/supabase/types.ts` from the hosted schema.
3. Set public `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` /
   `VITE_AUTH_MODE=email` / `VITE_TURNSTILE_SITE_KEY` for the production build,
   and server-only `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_MODE=email`, `CARD_SIGNING_KEY`,
   `MEMBER_ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY` as Netlify environment
   variables (server-side only; never prefixed with `VITE_`).
4. Confirm both storage buckets (`member-photos`, `paper-forms`) are private,
   create the first `super_admin` with TOTP (AAL2), and smoke-test on real phones.

`netlify.toml` sets `command = "bun run build"` and `publish = "dist"`; Nitro's
`netlify` preset emits the SSR catch-all function in `.netlify/functions-internal/server/`.
After a deploy, `python scripts/probe-public.py --base-url <public-url>` runs
read-only SSR and hydration checks on public routes.

Never commit `.env`, tokens, passwords, or SMTP/Turnstile credentials to the repo.

## Before public launch (owner review)

- Confirm the name spelling discrepancy: paper form prints `Dua Jaabi`, while
  the app/spec/declaration use `Duah Jaabi`.
- Replace the `kri` and `ff` translation identity placeholders and review
  French fallback before enabling those locales.
- Have the association approve the legal text in `/privacy` and `/terms`,
  contact details, retention periods, dues amounts and the deletion process.
#   D u a h _ J a a b i 
 
 