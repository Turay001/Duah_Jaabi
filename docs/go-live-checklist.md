# Duah Jaabi — Go-live checklist (owner actions)

This checklist covers owner-only steps. Do not commit secrets, tokens, passwords, or `.env`.

## 1) Create/link the Supabase project
1. Create a Supabase project in the Supabase dashboard (or confirm the existing project).
2. Copy the **project ref** (Dashboard URL or Project Settings). Do not share passwords in chat.
3. Authenticate Supabase CLI on your machine (one of):
   - Run `supabase login` in your terminal and complete browser login, OR
   - Set `SUPABASE_ACCESS_TOKEN` as an environment variable in your terminal session.
4. From the repo root (`Duah_Jaba/`), link the project:
   ```sh
   npx supabase link --project-ref <PROJECT_REF>
   ```
5. Review the migration plan before pushing:
   ```sh
   npx supabase db push --dry-run
   ```
6. Push migrations after review:
   ```sh
   npx supabase db push
   ```

## 2) Set environment variables (local / hosted)
Put these in `.env` locally (gitignored). Put server-only values in Cloudflare/hosting secrets for production.

Public (safe for client config, but still keep `.env` out of git):
- `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY=<publishable/anon key>`
- `SUPABASE_URL=https://<project-ref>.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY=<publishable/anon key>`

Server-only (NEVER in browser bundle, NEVER committed):
- `SUPABASE_SERVICE_ROLE_KEY=<service role key>`
- `CARD_SIGNING_KEY=<random secret>`
- `MEMBER_ENCRYPTION_KEY=<random secret>`

Generate the two secrets with a secure random generator (example):
```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Run it twice (once per key). **Back up `MEMBER_ENCRYPTION_KEY` securely.** Losing it makes encrypted private fields unrecoverable.

## 3) Storage buckets
Migrations create bucket definitions/policies for:
- `member-photos` (private)
- `paper-forms` (private)

After `db push`, confirm in Supabase Dashboard > Storage that both buckets exist and are private. If policies need adjustment, do it via a new migration (not manual SQL in production without tracking).

## 4) SMS OTP provider (real phones)
Local development uses Supabase test phone numbers / OTP `123456` (see `supabase/config.toml`).
For real phone OTP:
1. Supabase Dashboard > Authentication > Providers/Phone.
2. Configure an SMS provider (e.g. Twilio Verify) with provider credentials.
3. Add/confirm message templates and sender settings per provider.
4. Test sign-in/registration with a real Sierra Leone number before go-live.

## 5) First super admin + TOTP (AAL2)
1. Create/sign in the first admin user (phone/email as appropriate).
2. In SQL editor or via a secure admin process, grant `super_admin` role in `public.user_roles` for that user (chapter_id NULL). Example (replace UUID):
   ```sql
   insert into public.user_roles (user_id, role, chapter_id)
   values ('<USER_UUID>', 'super_admin', null);
   ```
3. Sign in as that admin and enroll an authenticator app (TOTP) from the Admin page MFA gate.
4. Confirm admin actions require AAL2 (second factor) before use.

## 6) Cloudflare production secrets
Set production secrets with Wrangler (do not put them in files committed to git):
```sh
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_PUBLISHABLE_KEY
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
wrangler secret put CARD_SIGNING_KEY
wrangler secret put MEMBER_ENCRYPTION_KEY
```
Also configure public Vite vars in the Cloudflare build environment as needed (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`).

## 7) Final verification before go-live
- Register member with photo (real device/slow network).
- Submit registration.
- Approve as chapter admin (AAL2).
- View digital card / QR.
- Verify public verify page.
- Revoke/suspend/reinstate and confirm status.
- Export data and confirm private fields included for owner only.
- Confirm no private fields appear on public pages/directories.
- Run `bunx tsc --noEmit`, `bun run test`, `bun run build`, and perf budget checks.
