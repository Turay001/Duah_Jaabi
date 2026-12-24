# Duah Jaabi — Milestone 1

Low-bandwidth, mobile-first membership platform for the Fullah community
association in Sierra Leone. Milestone 1 covers verified digital membership,
chapter-based review, a verifiable offline-capable membership card, and
privacy-controlled optional profile data. The milestone target is 1,000 verified
active members in 12 months.

Built with TanStack Start, TanStack Router, TanStack Query, React 19, Tailwind 4,
shadcn/Radix primitives, plain Supabase (Postgres/Auth/Storage), `vite-plugin-pwa`,
Vitest + jsdom and Playwright. Target runtime: Cloudflare (Nitro).

## What is included

- **Public pages**: `/` (live verified member count), `/about`, `/privacy`,
  `/terms`, `/login`, `/register`.
- **Registration**: phone OTP sign-in (`+232` normalized), step-by-step details
  with saved draft, passport photo compression to WebP, signed declaration with
  typed full name, terms/privacy opt-ins, and guardian consent for under-18s.
- **Walk-in paper-form enrollment** (`/admin/walk-in`): chapter admin creates the
  member account after AAL2, uploads the passport photo and signed paper form,
  and records the paper form number/date; same-phone OTP sign-in works afterwards.
- **Chapter administration** (`/admin`): TOTP (AAL2) gate, approval queue,
  reject with a reason shown to the member, membership ID issuance, fee
  recording, suspend/reinstate/revoke, chapter branch-code editing, growth
  stats and append-only recent activity.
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
  identity placeholders today, and `fr` falls back to English.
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

## Run locally

Requirements: [Bun](https://bun.sh), Docker Desktop, Supabase CLI, Python 3.12+
with Playwright (`python -m playwright install chromium`).

```sh
bun install
npx supabase start
npx supabase db reset
node scripts/seed.mjs
cp .env.example .env   # fill values from `npx supabase status -o json` and generate two random secrets
bun run dev            # http://127.0.0.1:8080
```

Local test phone OTP code is `123456` for the numbers listed in
`supabase/config.toml`. `scripts/seed.mjs` and the access-rule/E2E suites
hard-fail if pointed at a non-local Supabase URL.

### Checks

```sh
bunx tsc --noEmit
bun run test                          # Vitest unit tests
bun run test:rls                      # 87 access-rule tests against real local Supabase
bun run build                         # client + SSR + Nitro Cloudflare build
python scripts/perf-budget.py         # Moto G4 / Fast 3G measured budget
python tests/e2e/local_flow.py        # real local Supabase Playwright E2E (360px)
```

`.github/workflows/ci.yml` starts local Supabase, applies migrations, seeds,
and runs typecheck, unit tests, the RLS suite, build, performance budget and
the real Playwright E2E on every push and PR. `bun run preview` is not usable
with this Nitro Cloudflare output; the perf script serves `.output/public` with
gzip and proxies SSR to `.output/server/index.mjs`.

## Performance budget (CI-enforced)

Measured with `python scripts/perf-budget.py` against the production build
(`.output/public` + `.output/server/index.mjs`) in Chromium emulating Moto G4,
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

## Deploy (live Supabase + Cloudflare)

Owner-only steps, including Twilio SMS setup, migrations, secrets and
verification, are in [`docs/go-live-checklist.md`](docs/go-live-checklist.md).

1. Configure a real SMS provider (Twilio / Twilio Verify) in the hosted
   Supabase Dashboard > Authentication > Providers > Phone, and enable TOTP MFA.
2. Link and push `supabase/migrations/` to the hosted project; regenerate
   `src/integrations/supabase/types.ts` from the hosted schema.
3. Set public `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` for the
   production build, and server-only `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CARD_SIGNING_KEY`,
   `MEMBER_ENCRYPTION_KEY` as Cloudflare secrets.
4. Confirm both storage buckets (`member-photos`, `paper-forms`) are private,
   create the first `super_admin` with TOTP (AAL2), and smoke-test on real phones.

Never commit `.env`, tokens, passwords, or Twilio credentials to the repo.

## Before public launch (owner review)

- Confirm the name spelling discrepancy: paper form prints `Dua Jaabi`, while
  the app/spec/declaration use `Duah Jaabi`.
- Replace the `kri` and `ff` translation identity placeholders and review
  French fallback before enabling those locales.
- Have the association approve the legal text in `/privacy` and `/terms`,
  contact details, retention periods, dues amounts and the deletion process.
