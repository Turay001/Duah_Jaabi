#!/usr/bin/env node
/**
 * Seeds a local/dev Supabase project with demo data.
 *
 * Requires env vars (never printed):
 * - SUPABASE_URL
 * - SUPABASE_SERVICE_ROLE_KEY
 *
 * Usage:
 *   node scripts/seed.mjs
 */
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const url = process.env.SUPABASE_URL;
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRole) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
let host;
try {
  host = new URL(url).hostname;
} catch {
  console.error("SUPABASE_URL is not a valid URL.");
  process.exit(1);
}
if (host !== "127.0.0.1" && host !== "localhost") {
  console.error(
    "Refusing to seed a non-local Supabase project. Seed is for local development only.",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function ensureUser({ email, phone, password, role, chapterId }) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    phone,
    password,
    email_confirm: true,
    phone_confirm: true,
    user_metadata: { seeded: true },
  });
  if (error) {
    // If user exists, try to find it.
    const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = list?.users?.find((u) => u.email === email || u.phone === phone);
    if (!existing) throw error;
    return existing;
  }
  const user = data.user;
  if (role) {
    const { error: roleErr } = await supabase.from("user_roles").upsert({
      user_id: user.id,
      role,
      chapter_id: chapterId ?? null,
    });
    if (roleErr) throw roleErr;
  }
  return user;
}

async function main() {
  const { data: chapters, error: chapterErr } = await supabase
    .from("chapters")
    .select("id,name,branch_code")
    .order("name");
  if (chapterErr) throw chapterErr;
  const byCode = new Map(chapters.map((c) => [c.branch_code, c]));
  const waU = byCode.get("WAU");
  const bo = byCode.get("BO");
  if (!waU || !bo) throw new Error("Expected seeded chapters WAU and BO.");

  console.log("Seeding demo users (credentials are fixed local-dev defaults)...");
  await ensureUser({
    email: "superadmin@example.com",
    phone: "+23276000001",
    password: "Password123!",
    role: "super_admin",
    chapterId: null,
  });
  await ensureUser({
    email: "districtadmin@example.com",
    phone: "+23276000002",
    password: "Password123!",
    role: "district_admin",
    chapterId: waU.id,
  });
  await ensureUser({
    email: "boadmin@example.com",
    phone: "+23276000004",
    password: "Password123!",
    role: "district_admin",
    chapterId: bo.id,
  });
  const member = await ensureUser({
    email: "member@example.com",
    phone: "+23276000003",
    password: "Password123!",
    role: "member",
    chapterId: null,
  });

  // Mark demo member as approved with a card for local testing.
  const memberId = member.id;
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const { error: pErr } = await supabase.from("profiles").upsert({
    id: memberId,
    full_name: "Demo Member",
    phone: "+23276000003",
    sex: "Female",
    category: "Ordinary",
    chapter_id: waU.id,
    area_zone: "Freetown",
    status: "APPROVED",
    photo_path: null,
  });
  if (pErr) throw pErr;

  const year = new Date().getFullYear();
  const { error: seqErr } = await supabase.from("card_sequences").upsert({
    chapter_id: waU.id,
    year,
    next_number: 2,
  });
  if (seqErr) throw seqErr;

  const { error: cErr } = await supabase.from("membership_cards").upsert({
    id: crypto.randomUUID(),
    member_id: memberId,
    membership_id: `DJ-WAU-${String(year).slice(-2)}-0001`,
    token_hash: tokenHash,
  });
  if (cErr && !String(cErr.message).includes("duplicate")) throw cErr;

  console.log("Seed complete.");
  console.log(
    "Demo accounts: superadmin@example.com / districtadmin@example.com / member@example.com",
  );
  console.log("Local test phone OTP code (config.toml): 123456");
  console.log("NOTE: card token was generated locally for seed only and not printed.");
}

main().catch((e) => {
  console.error("Seed failed:", e.message);
  process.exit(1);
});
