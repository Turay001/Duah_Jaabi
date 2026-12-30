#!/usr/bin/env node
/**
 * Removes leftover Duah Jaabi test data created by automated runs.
 *
 * Targets only users marked with user_metadata.test_marker === "duah-jaabi-test".
 * Optional: --run-id <id> limits cleanup to one run.
 *
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (from env / .env.local).
 * Refuses to run unless the target is local or the allowed staging project ref.
 */
import { createClient } from "@supabase/supabase-js";
import { assertSafeProjectTarget, envValue, loadEnv } from "./env-guard.mjs";

const fileEnv = loadEnv();
const env = (key) => envValue(key, fileEnv);

function argValue(name) {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return "";
  return process.argv[idx + 1] ?? "";
}

const runIdFilter = argValue("--run-id").trim();
const url = env("SUPABASE_URL");
const serviceRole = env("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !serviceRole) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

try {
  const target = assertSafeProjectTarget({ url, fileEnv, label: "Cleanup" });
  console.log(`Cleanup target: ${target.mode}${target.ref ? ` (${target.ref})` : ""}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

const admin = createClient(url, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function listMarkedUsers() {
  const users = [];
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) {
      const meta = (u.user_metadata ?? {});
      if (meta.test_marker !== "duah-jaabi-test") continue;
      if (runIdFilter && meta.test_run !== runIdFilter) continue;
      users.push({ id: u.id, email: u.email ?? "", runId: String(meta.test_run ?? "") });
    }
    if (data.users.length < 1000) break;
    page++;
  }
  return users;
}

async function removeStoragePrefix(bucket, prefix) {
  const { data: files, error } = await admin.storage.from(bucket).list(prefix);
  if (error || !files || files.length === 0) return 0;
  const paths = files.map((f) => `${prefix}/${f.name}`);
  const { error: rmErr } = await admin.storage.from(bucket).remove(paths);
  if (rmErr) return 0;
  return paths.length;
}

async function cleanupUser(user) {
  let storageObjects = 0;
  for (const bucket of ["member-photos", "paper-forms"]) {
    storageObjects += await removeStoragePrefix(bucket, user.id);
  }

  // Delete rows that are safe to delete. Order respects FKs.
  await admin.from("membership_cards").delete().eq("member_id", user.id);
  await admin.from("sms_otps").delete().eq("member_id", user.id);
  await admin.from("user_roles").delete().eq("user_id", user.id);
  // consent_records and audit_logs are append-only by trigger; they cannot be deleted.
  // They remain identifiable by member_id/actor_id = user.id and the test marker run.
  await admin.from("profiles").delete().eq("id", user.id);
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error(`  failed to delete auth user ${user.id}: ${error.message}`);
    return { ok: false, storageObjects };
  }
  return { ok: true, storageObjects };
}

async function cleanupTestChapters() {
  // Test chapters created by RLS tests use code like X<hex> and name "Test Chapter ...".
  // Only remove chapters that have no profiles attached.
  const { data: chapters, error } = await admin
    .from("chapters")
    .select("id,name,branch_code")
    .like("name", "Test Chapter %");
  if (error || !chapters) return 0;
  let removed = 0;
  for (const c of chapters) {
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("chapter_id", c.id);
    if ((count ?? 0) > 0) continue;
    const { error: delErr } = await admin.from("chapters").delete().eq("id", c.id);
    if (!delErr) removed++;
  }
  return removed;
}

async function main() {
  const users = await listMarkedUsers();
  console.log(`Found ${users.length} marked test user(s)${runIdFilter ? ` for run ${runIdFilter}` : ""}.`);
  let deleted = 0;
  let storageObjects = 0;
  for (const user of users) {
    const result = await cleanupUser(user);
    storageObjects += result.storageObjects;
    if (result.ok) deleted++;
  }
  const chaptersRemoved = await cleanupTestChapters();
  console.log(
    `Cleanup complete. Deleted users: ${deleted}/${users.length}. Storage objects removed: ${storageObjects}. Test chapters removed: ${chaptersRemoved}.`,
  );
  console.log(
    "Note: consent_records and audit_logs are append-only and cannot be deleted by design. " +
      "Test rows remain identifiable by the deleted test user IDs and the test_run metadata recorded before deletion.",
  );
}

main().catch((e) => {
  console.error("Cleanup failed:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
