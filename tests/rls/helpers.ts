import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type TargetMode = "local" | "staging";

function readDotEnv(file: string) {
  try {
    const out: Record<string, string> = {};
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!m || m[1].startsWith("#")) continue;
      let value = m[2];
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      out[m[1]] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function loadTestEnv() {
  const fileEnv = {
    ...readDotEnv(path.resolve(".env")),
    ...readDotEnv(path.resolve(".env.local")),
  };
  // Do not override explicit process env (CI sets these).
  for (const [k, v] of Object.entries(fileEnv)) {
    if (!process.env[k]) process.env[k] = v;
  }
}

export function projectRefFromUrl(url: string) {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { error: "SUPABASE_URL is not a valid URL." as const };
  }
  if (host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1") {
    return { local: true as const, host, ref: null };
  }
  const m = /^([a-z0-9-]+)\.supabase\.co$/i.exec(host);
  if (m) return { local: false as const, host, ref: m[1].toLowerCase() };
  return { local: false as const, host, ref: null };
}

export function assertSafeProjectTarget(opts?: {
  url?: string;
  allowedRef?: string;
  blockedRef?: string;
  label?: string;
}) {
  const url = opts?.url ?? process.env.SUPABASE_URL ?? "";
  const allowed = (opts?.allowedRef ?? process.env.SUPABASE_PROJECT_REF_ALLOWED ?? "")
    .trim()
    .toLowerCase();
  const blocked = (opts?.blockedRef ?? process.env.SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED ?? "")
    .trim()
    .toLowerCase();
  const label = opts?.label ?? "This test";

  if (!url) {
    throw new Error(
      `${label} requires SUPABASE_URL. Set staging values in .env.local or use local Supabase.`,
    );
  }
  const parsed = projectRefFromUrl(url);
  if ("error" in parsed) throw new Error(parsed.error);
  if (parsed.local) return { mode: "local" as const, host: parsed.host, ref: null, url };

  const ref = parsed.ref;
  if (!ref) {
    throw new Error(
      `${label} refuses to run against a non-local Supabase URL (${parsed.host}) because the project ref cannot be verified. Use a https://<ref>.supabase.co staging URL.`,
    );
  }
  if (blocked && ref === blocked) {
    throw new Error(
      `${label} refuses to run against the blocked production project ref (${ref}). Use the staging project.`,
    );
  }
  if (!allowed) {
    throw new Error(
      `${label} refuses to run against hosted Supabase without SUPABASE_PROJECT_REF_ALLOWED. Set the staging project ref in .env.local.`,
    );
  }
  if (ref !== allowed) {
    throw new Error(
      `${label} refuses to run against project ref "${ref}" because it does not match SUPABASE_PROJECT_REF_ALLOWED. Use the staging project.`,
    );
  }
  return { mode: "staging" as const, host: parsed.host, ref, url };
}

export function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export function makeAdminClient() {
  const url = requiredEnv("SUPABASE_URL");
  const key = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function makeAnonClient() {
  const url = requiredEnv("SUPABASE_URL");
  const key = requiredEnv("SUPABASE_PUBLISHABLE_KEY");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function testRunId() {
  return (
    process.env.TEST_RUN_ID ||
    `rls-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`
  );
}

export function testPassword(runId: string) {
  // Deterministic per-run password; never printed.
  return `Tt!${crypto.createHash("sha256").update(runId).digest("hex").slice(0, 20)}1`;
}

function uniqueSuffix(runId: string, label: string) {
  // Stable numeric suffix per (run,label) for unique phones.
  const n = parseInt(crypto.createHash("sha256").update(`${runId}:${label}`).digest("hex").slice(0, 8), 16);
  return String(n % 100000000).padStart(8, "0");
}

export function testPhone(runId: string, label: string) {
  // Unique, valid-looking E.164 test number (Sierra Leone range) per run+label.
  return `+23279${uniqueSuffix(runId, label)}`;
}

export function testEmail(runId: string, label: string) {
  return `${runId}-${label}-${uniqueSuffix(runId, label)}@test.invalid`.toLowerCase();
}

export async function createTestUser(
  admin: SupabaseClient,
  opts: { runId: string; label: string; phone?: string },
) {
  const email = testEmail(opts.runId, opts.label);
  const phone = opts.phone ?? testPhone(opts.runId, opts.label);
  const password = testPassword(opts.runId);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    phone,
    phone_confirm: true,
    user_metadata: { test_run: opts.runId, test_marker: "duah-jaabi-test", label: opts.label },
  });
  if (error) {
    // If a previous run left the user behind (same deterministic run id), reuse it.
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = list?.users?.find((u) => u.email?.toLowerCase() === email);
    if (!existing) throw error;
    // Ensure password/phone are known for sign-in/profile setup.
    await admin.auth.admin.updateUserById(existing.id, { password, phone, phone_confirm: true });
    return { id: existing.id, email, password, phone };
  }
  return { id: data.user!.id, email, password, phone };
}

export async function signInPassword(email: string, password: string) {
  const client = makeAnonClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { client, session: data.session, user: data.user };
}

function base32Decode(input: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.toUpperCase().replace(/=+$/g, "").replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totp(secret: string, now = Date.now(), step = 30, digits = 6) {
  const key = base32Decode(secret);
  const counter = Math.floor(now / 1000 / step);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    10 ** digits;
  return String(code).padStart(digits, "0");
}

async function signInFresh(email: string, password: string) {
  const { client } = await signInPassword(email, password);
  return client;
}

/**
 * Enrol TOTP for a user and return an AAL2-authenticated client.
 * Reuses an existing verified TOTP factor when present (idempotent across retries).
 */
export async function signInWithAal2(email: string, password: string) {
  const client = await signInFresh(email, password);
  const { data: factorsData, error: lfErr } = await client.auth.mfa.listFactors();
  if (lfErr) throw lfErr;

  let factorId = factorsData.totp.find((f) => f.status === "verified")?.id ?? null;
  let secret: string | null = null;

  if (!factorId) {
    // Clean up stale unverified factors from prior broken runs.
    for (const f of factorsData.totp.filter((x) => x.status !== "verified")) {
      await client.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data: enroll, error: enrollErr } = await client.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `test-${Date.now()}`,
    });
    if (enrollErr) throw enrollErr;
    factorId = enroll.id;
    secret = enroll.totp.secret;
  } else {
    // Existing verified factor: we don't know the secret. Create a fresh factor.
    // But creating many factors is messy. Instead, enroll a new one and use it.
    // For idempotency on local reruns, we unenroll old verified test factors and re-enroll.
    // Simpler: unenroll verified test factors and re-enroll fresh.
    for (const f of factorsData.totp) {
      await client.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data: enroll, error: enrollErr } = await client.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `test-${Date.now()}`,
    });
    if (enrollErr) throw enrollErr;
    factorId = enroll.id;
    secret = enroll.totp.secret;
  }

  if (!secret) throw new Error("TOTP secret unavailable after enrolment.");
  const { data: challenge, error: chErr } = await client.auth.mfa.challenge({ factorId });
  if (chErr) throw chErr;
  const { error: vErr } = await client.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code: totp(secret),
  });
  if (vErr) throw vErr;

  // Return a fresh client carrying the AAL2 session.
  const { data: sessionData } = await client.auth.getSession();
  const authed = makeAnonClient();
  if (sessionData.session) {
    await authed.auth.setSession({
      access_token: sessionData.session.access_token,
      refresh_token: sessionData.session.refresh_token,
    });
  }
  return { client: authed, factorId, secret };
}

export async function cleanupTestRun(admin: SupabaseClient, runId: string) {
  // Find test users by marker.
  const users: { id: string; email?: string }[] = [];
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) {
      const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
      if (meta.test_marker === "duah-jaabi-test" && meta.test_run === runId) {
        users.push({ id: u.id, email: u.email });
      }
    }
    if (data.users.length < 1000) break;
    page++;
  }

  for (const u of users) {
    // Storage objects (best effort).
    for (const bucket of ["member-photos", "paper-forms"]) {
      const { data: files } = await admin.storage.from(bucket).list(u.id);
      if (files && files.length > 0) {
        await admin.storage.from(bucket).remove(files.map((f) => `${u.id}/${f.name}`));
      }
    }
    // DB rows that can be deleted (order matters for FKs).
    await admin.from("membership_cards").delete().eq("member_id", u.id);
    await admin.from("sms_otps").delete().eq("member_id", u.id);
    await admin.from("user_roles").delete().eq("user_id", u.id);
    // consent_records/audit_logs are append-only by design; leave them (identified by user id).
    await admin.from("profiles").delete().eq("id", u.id);
    await admin.auth.admin.deleteUser(u.id);
  }

  return { deletedUsers: users.length };
}
