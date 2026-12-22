# Duah Jaabi — Milestone 1

Low-bandwidth, mobile-first membership platform for the Fullah community
association in Sierra Leone. Milestone 1 covers verified digital membership,
chapter-based review, a verifiable offline-capable membership card, and
privacy-controlled optional profile data. The milestone target is 1,000 verified
active members in 12 months.

Built with TanStack Start, TanStack Router, TanStack Query, React 19, Tailwind 4,
shadcn/Radix primitives, Lovable Cloud (Supabase), `vite-plugin-pwa`, Vitest +
jsdom and Playwright.

## What is included

- **Public pages**: `/` (live verified member count), `/about`, `/privacy`,
  `/terms`, `/login`, `/register`.
- **Registration**: phone OTP sign-in (`+232` normalized), step-by-step details
  with saved draft, passport photo compression to WebP, signed declaration with
  typed full name, terms/privacy opt-ins, and guardian consent for under-18s.
- **Chapter administration** (`/admin`): TOTP (AAL2) gate, approval queue,
  reject with a reason shown to the member, membership ID issuance, fee
  recording, card revocation, chapter branch-code editing, growth stats and
  append-only recent activity.
- **Member dashboard** (`/dashboard`): status, digital card with QR verification
  link, PNG card download, print view, data export, deletion request, and
  optional encrypted profile (`/profile`).
- **Public verification** (`/verify/<token>`): HMAC-signed token, hashed at
  rest; shows only name, photograph, chapter, category and ACTIVE/REVOKED
  status; `no-store`, `noindex` and `X-Robots-Tag: noindex`.
- **Offline support**: service worker precaches only the shared shell; a
  public-only local card snapshot keeps the card viewable offline with an
  explicit revocation warning. Offline verification refuses to show a cached
  ACTIVE badge; online verification is authoritative.
- **Internationalization**: English source strings are translation keys in
  `src/lib/i18n`. Locale dictionaries (`kri`, `ff`, `fr`) are lazy-loaded from
  the topline language switcher; unreviewed strings stay in English rather than
  publishing unchecked community-language translations.
- **Data saver**: toggle in the topline reduces decorative imagery.

## Architecture and privacy model

- Schema and RPCs live in `drizzle/migrations/` and are managed by Lovable Cloud;
  do not edit them by hand. See `docs/lovable-schema-requests.md` for requested
  schema changes.
- Roles are stored separately from profiles in `user_roles`. RLS policies and
  `can_admin(chapter_id)` require chapter scope plus `aal2`; status transitions
  go through database RPCs (`save_registration`, `approve_member`,
  `admin_member_action`, `record_member_fee`, `update_chapter_code`), never
  direct client writes.
- `tribe_clan`, `marital_status`, `spouse_name`, `next_of_kin_name` and
  `next_of_kin_phone` are encrypted client/server-side with AES-GCM using
  `MEMBER_ENCRYPTION_KEY` and stored only in `profiles.private_encrypted`.
  They never appear in directories, public verification, offline snapshots or
  admin column lists.
- Card tokens are HMAC-SHA256 signatures using `CARD_SIGNING_KEY` with
  constant-time comparison; only their SHA-256 hashes are persisted.
- All private routes and verification results set `Cache-Control: private,
  no-store` or `no-store`. Member caches are cleared on sign-out.
- Security controls and follow-ups are documented in `docs/security-review.md`.

## Run locally

Requirements: [Bun](https://bun.sh), Python 3.12+ with Playwright
(`python -m playwright install chromium`).

```sh
bun install
cp .env.example .env
```

For local development without a live Supabase project, point both URL variables
at the bundled Supabase-compatible harness (`tests/e2e/mock-supabase.ts`):

```sh
# .env (gitignored; never commit secret values)
VITE_SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_dev
SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_dev
SUPABASE_SERVICE_ROLE_KEY=sb_secret_local_dev
CARD_SIGNING_KEY=<random 32-byte hex>
MEMBER_ENCRYPTION_KEY=<random 32-byte hex>
```

Then start the harness and the app in two terminals:

```sh
bun tests/e2e/mock-supabase.ts   # port 54321; OTP 123456; /mock/grant-admin
bun run dev                      # port 8080
```

The harness is for development and CI only. It mirrors the RLS policies and RPC
contracts in `drizzle/migrations/` in memory, and `/mock/grant-admin` grants a
test phone the district-admin role so the approval flow can be exercised.

### Checks

```sh
bunx tsc --noEmit
bun run test                     # Vitest: 24 unit tests
bun run build                    # client + SSR + Nitro Cloudflare build
python scripts/perf-budget.py    # Moto G4 / Fast 3G measured budget
python tests/e2e/smoke.py        # full-flow Playwright smoke test (needs dev + harness)
```

`.github/workflows/ci.yml` runs typecheck, unit tests, build, the performance
budget, the mock harness, and the Playwright smoke test on every push and PR.
`bun run preview` is not usable with this Nitro Cloudflare output; the perf
script serves `.output/public` with gzip and proxies SSR to
`.output/server/index.mjs`.

## Performance budget (measured)

Measured with `python scripts/perf-budget.py` against the production build
(`.output/public` + `.output/server/index.mjs`) in Chromium emulating Moto G4,
Fast 3G (1.6 Mbps down, 150 ms RTT) and 4× CPU throttling, cache disabled,
360px viewport:

| Route       | First-load transfer |       LCP | Route-specific JS (gzip) |
| ----------- | ------------------: | --------: | -----------------------: |
| `/` (Home)  | 152,084 B (148.5 KB) | 2307.8 ms |              0 B (0.0 KB) |
| `/register` | 151,976 B (148.4 KB) | 1070.0 ms |          4,343 B (4.2 KB) |

Budgets enforced by CI: first load < 150 KB transferred, LCP < 3 s,
route-specific JS < 70 KB gzip, no web fonts, WebP content images, no
`og:image`/`twitter:image` tags. Locale dictionaries, QR code generation,
zod validation, photo compression, registration steps 2–4 and the Supabase auth
SDK are lazy-loaded and excluded from the initial shell and SW precache.

## Deploy with Lovable Cloud

1. Connect Supabase in Lovable and apply the migrations in
   `drizzle/migrations/` (Lovable manages schema changes).
2. Configure secrets in Lovable: `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `CARD_SIGNING_KEY`, `MEMBER_ENCRYPTION_KEY`. Never put secret values in
   the repo or browser code.
3. Register `https://<your-domain>/auth` (and the dev origin) as an allowed
   redirect URL in Supabase Auth and enable phone OTP plus TOTP MFA.
4. Verify that `/health` and the public member count return live data, then
   smoke-test registration → MFA → approval → card verification on the real
   backend.

## Before public launch (owner review)

- Complete the schema/RPC requests in `docs/lovable-schema-requests.md`.
- Confirm whether a photograph should block `validate_profile` for PENDING
  members (the spec does not list photo as blocking).
- Have the association approve the legal text in `/privacy` and `/terms`,
  contact details, retention periods, dues amounts and the deletion process.
- Review Krio, Fulfulde and French translations before enabling them in
  `src/lib/i18n`; they are placeholders today.
- Verify against the live Lovable Cloud backend; this workspace had no
  Lovable-provided credentials, so all measured checks ran against the local
  Supabase-compatible harness.
