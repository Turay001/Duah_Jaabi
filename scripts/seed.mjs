#!/usr/bin/env node
/**
 * Seeds a local/dev Supabase project with demo data.
 *
 * Requires env vars (never printed; falls back to reading .env / .env.local):
 * - SUPABASE_URL
 * - SUPABASE_SERVICE_ROLE_KEY
 * - CARD_SIGNING_KEY (optional; enables real verifiable card tokens for seeded cards)
 *
 * Usage:
 *   node scripts/seed.mjs
 */
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function readDotEnv(file) {
  try {
    const out = {};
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

const fileEnv = {
  ...readDotEnv(path.resolve(".env")),
  ...readDotEnv(path.resolve(".env.local")),
};
const env = (key) => process.env[key] || fileEnv[key] || "";

const url = env("SUPABASE_URL");
const serviceRole = env("SUPABASE_SERVICE_ROLE_KEY");
const signingKey = env("CARD_SIGNING_KEY");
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
if (host !== "127.0.0.1" && host !== "localhost" && host !== "[::1]") {
  console.error(
    "Refusing to seed a non-local Supabase project. Seed is for local development only.",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function cardTokenAndHash(cardId) {
  if (!signingKey) {
    const fallback = crypto.randomBytes(32).toString("hex");
    return { tokenHash: sha256Hex(fallback) };
  }
  const signature = crypto.createHmac("sha256", signingKey).update(cardId).digest("hex");
  const token = `${cardId}.${signature}`;
  return { tokenHash: sha256Hex(token) };
}

async function ensureUser({ email, phone, password, role, chapterId }) {
  let user = null;
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    phone,
    password,
    email_confirm: true,
    phone_confirm: true,
    user_metadata: { seeded: true },
  });
  if (error) {
    const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = list?.users?.find(
      (u) =>
        (email && u.email?.toLowerCase() === email.toLowerCase()) ||
        (phone && (u.phone === phone || u.phone === phone.replace(/^\+/, ""))),
    );
    if (!existing) throw error;
    user = existing;
  } else {
    user = data.user;
  }

  if (role) {
    let q = supabase.from("user_roles").select("id").eq("user_id", user.id).eq("role", role);
    q = chapterId ? q.eq("chapter_id", chapterId) : q.is("chapter_id", null);
    const { data: existingRoles, error: readErr } = await q.limit(1);
    if (readErr) throw readErr;
    if (!existingRoles?.length) {
      const { error: roleErr } = await supabase.from("user_roles").insert({
        user_id: user.id,
        role,
        chapter_id: chapterId ?? null,
      });
      if (roleErr) throw roleErr;
    }
  }

  const { error: baseProfileErr } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      phone,
    },
    { onConflict: "id" },
  );
  if (baseProfileErr) throw baseProfileErr;

  return user;
}

const SEED_WEBP = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");

async function seedProfileAndCard(user, profileFields, cardSpec) {
  const photoPath = `${user.id}/seed-photo.webp`;
  const { error: uploadErr } = await supabase.storage
    .from("member-photos")
    .upload(photoPath, SEED_WEBP, { contentType: "image/webp", upsert: true });
  if (uploadErr) throw uploadErr;

  const { error: pErr } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      sex: "Female",
      category: "Ordinary",
      country_of_residence: "Sierra Leone",
      photo_path: photoPath,
      date_of_birth: "1992-04-15",
      ...profileFields,
    },
    { onConflict: "id" },
  );
  if (pErr) throw pErr;

  if (cardSpec) {
    const { tokenHash } = await cardTokenAndHash(cardSpec.id);
    const { error: cErr } = await supabase.from("membership_cards").upsert(
      {
        id: cardSpec.id,
        member_id: user.id,
        membership_id: cardSpec.membershipId,
        token_hash: tokenHash,
        revoked_at: cardSpec.revoked ? new Date().toISOString() : null,
      },
      { onConflict: "member_id" },
    );
    if (cErr) throw cErr;
  }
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
  const year = new Date().getFullYear();
  const { error: seqErr } = await supabase.from("card_sequences").upsert({
    chapter_id: waU.id,
    year,
    next_number: 10,
  });
  if (seqErr) throw seqErr;

  await seedProfileAndCard(
    member,
    {
      full_name: "Demo Member",
      phone: "+23276000003",
      chapter_id: waU.id,
      area_zone: "Freetown",
      status: "APPROVED",
    },
    {
      id: "d0000000-0000-4000-8000-000000000001",
      membershipId: `DJ-WAU-${String(year).slice(-2)}-0001`,
      revoked: false,
    },
  );

  // Extra member states for QA / link checks / functional walkthroughs.
  // Phone numbers use dedicated local test_otp entries (never used by local_flow.py).
  const extraStates = [
    {
      key: "pending",
      email: "pending@example.com",
      phone: "+23276200005",
      fullName: "Pending Person",
      profile: { status: "PENDING" },
      card: null,
    },
    {
      key: "rejected",
      email: "rejected@example.com",
      phone: "+23276200006",
      fullName: "Rejected Person",
      profile: {
        status: "REJECTED",
        rejection_reason: "Sample review note: please confirm your residential area.",
      },
      card: null,
    },
    {
      key: "suspended",
      email: "suspended@example.com",
      phone: "+23276200007",
      fullName: "Suspended Person",
      profile: { status: "SUSPENDED" },
      card: {
        id: "d0000000-0000-4000-8000-000000000007",
        membershipId: `DJ-WAU-${String(year).slice(-2)}-0002`,
        revoked: false,
      },
    },
    {
      key: "revoked",
      email: "revoked@example.com",
      phone: "+23276200008",
      fullName: "Revoked Person",
      profile: { status: "APPROVED" },
      card: {
        id: "d0000000-0000-4000-8000-000000000008",
        membershipId: `DJ-WAU-${String(year).slice(-2)}-0003`,
        revoked: true,
      },
    },
  ];

  // Opt-in only: local_flow.py expects an empty approval queue after seeding.
  const includeExtraStates = env("SEED_EXTRA_STATES") === "1";
  if (includeExtraStates) {
    for (const item of extraStates) {
      const user = await ensureUser({
        email: item.email,
        phone: item.phone,
        password: "Password123!",
        role: "member",
        chapterId: null,
      });
      await seedProfileAndCard(
        user,
        {
          full_name: item.fullName,
          phone: item.phone,
          chapter_id: waU.id,
          area_zone: "Freetown",
          ...item.profile,
        },
        item.card,
      );
    }
  }

  // Record non-secret QA account identifiers locally (gitignored node_modules cache).
  try {
    const outDir = path.resolve("node_modules", ".cache", "duah-qa");
    fs.mkdirSync(outDir, { recursive: true });
    const accounts = {
      superAdmin: { email: "superadmin@example.com", phone: "+23276000001" },
      districtAdminWau: { email: "districtadmin@example.com", phone: "+23276000002" },
      memberApproved: { email: "member@example.com", phone: "+23276000003" },
      districtAdminBo: { email: "boadmin@example.com", phone: "+23276000004" },
    };
    if (includeExtraStates) {
      for (const item of extraStates) {
        accounts[item.key] = { email: item.email, phone: item.phone };
      }
    }
    fs.writeFileSync(
      path.join(outDir, "seed-users.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          accounts,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
  } catch {
    // Metadata file is optional; never fail seeding for it.
  }

  console.log("Seed complete.");
  console.log(
    includeExtraStates
      ? "Demo accounts: superadmin@example.com / districtadmin@example.com / member@example.com (+ pending, rejected, suspended, revoked states)"
      : "Demo accounts: superadmin@example.com / districtadmin@example.com / member@example.com",
  );
  console.log("Local test phone OTP code (config.toml): 123456");
}

main().catch((e) => {
  console.error("Seed failed:", e.message);
  process.exit(1);
});
