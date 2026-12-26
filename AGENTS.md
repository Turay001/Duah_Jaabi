# Duah Jaabi (Milestone 1)

## Owner decisions

- This project uses **plain Supabase** (own project, Supabase CLI, SQL migrations in `supabase/migrations/`). The agent owns the schema and migrations.
- Never run `supabase login`, `supabase link`, or `supabase db push`, and never use hosted credentials. The owner runs every hosted command.
- Never edit a migration that has been applied or pushed. Fix with a new migration. Every new migration must apply cleanly from empty with `npx supabase db reset`.
- Photo is required to submit a registration. Keep the database rule; the UI must explain it clearly and fail gracefully on slow networks.
- Performance budget: Home ≤ 120 KB transferred; other routes ≤ 150 KB first load; < 70 KB compressed JS per route; LCP < 3 s on emulated Moto G4 / Fast 3G; no web fonts; WebP images. CI fails on overage.
- Do not start Milestone 2.

## Working rules

- Do not rewrite published git history. Commits pushed should keep the branch in a working state.
- Small conventional commits. Format only files you touch with Prettier.
- Do not hand-edit generated files (`src/routeTree.gen.ts`). Regenerate Supabase types with `supabase gen types`.
- No secrets in the repo. `.env` is gitignored; `.env.example` contains names only. Never print secret values.
- Server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `CARD_SIGNING_KEY`, `MEMBER_ENCRYPTION_KEY`) are used only in server functions / server-only modules, never in browser bundles.

## Project architecture

- TanStack Start + TanStack Router + React 19 + TanStack Query + Tailwind 4 + shadcn/Radix, Supabase (Postgres/Auth/Storage), vite-plugin-pwa, Vitest + Playwright, bun. Target: Cloudflare (Nitro).
- Private membership information stays in protected tables; private details (tribe/clan, family, next of kin) are AES-GCM encrypted and never shown in directories/public pages. Select explicit profile columns; never `select('*')` for admin/client views that could expose private fields.
- Admin actions require chapter-scoped role + AAL2, enforced in RLS and RPCs. Status changes only through RPCs; no client-side self-approval.
- RLS on every table. Audit log and consent records are append-only (triggers).
- English source strings are translation keys in `src/lib/i18n` (`t('English text')`).
- Offline support via Workbox; clear member caches on sign-out to protect shared devices. Verification must not show a stale ACTIVE badge offline.
- No marketing video or promo scripts.
