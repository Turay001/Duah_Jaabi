import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import {
  assertSafeProjectTarget,
  cleanupTestRun,
  createTestUser,
  loadTestEnv,
  makeAdminClient,
  makeAnonClient,
  requiredEnv,
  signInPassword,
  signInWithAal2,
  testRunId,
} from "./helpers";

loadTestEnv();
const runId = testRunId();

function assertProjectGuard() {
  const missing = [
    ["SUPABASE_URL", process.env.SUPABASE_URL],
    ["SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY],
    ["SUPABASE_PUBLISHABLE_KEY", process.env.SUPABASE_PUBLISHABLE_KEY],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  expect(missing, "Supabase variables are required; set staging .env.local or local Supabase env").toEqual([]);
  assertSafeProjectTarget({ label: "Chapter RLS tests" });
}

function userClient(token: string) {
  return createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const TINY_WEBP = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");

describe("global chapters and registration (real Supabase, local or staging)", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let internationalId: string;
  let districtId: string;
  let ukUser: string;
  let guineaUser: string;
  let slUser: string;
  let districtAdmin: string;
  let superAdmin: string;
  let ukToken: string;
  let guineaToken: string;
  let slToken: string;
  let districtAdminAal2: string;
  let superAal2: string;
  let superAal1: string;
  let createdChapterId: string | null = null;
  let setupError: Error | null = null;

  beforeAll(async () => {
    try {
      assertProjectGuard();
      admin = makeAdminClient();
      anon = makeAnonClient();
      await cleanupTestRun(admin, runId).catch(() => {});

    const { data: chapters, error } = await admin.from("chapters").select("*");
    expect(error).toBeNull();
    const intl = chapters!.find((c) => c.branch_code === "INT");
    expect(intl).toBeTruthy();
    expect(intl!.international).toBe(true);
    expect(intl!.name).toBe("International (Diaspora)");
    const originalCodes = [
      "BOM", "FAL", "KOI", "TON", "KAM", "KAR", "POL", "BO",
      "BON", "MOY", "PUJ", "KAI", "KEN", "KON", "WAR", "WAU",
    ];
    expect(
      originalCodes.every((code) =>
        chapters!.some((c) => c.branch_code === code && c.international === false),
      ),
    ).toBe(true);
    expect(chapters!.filter((c) => c.international).map((c) => c.branch_code)).toEqual(["INT"]);
    internationalId = intl!.id;
    districtId = chapters!.find((c) => c.branch_code === "WAU")!.id;

    const uk = await createTestUser(admin, { runId, label: "uk" });
    const gn = await createTestUser(admin, { runId, label: "guinea" });
    const sl = await createTestUser(admin, { runId, label: "sl" });
    const da = await createTestUser(admin, { runId, label: "district-admin" });
    const sa = await createTestUser(admin, { runId, label: "super-admin" });
    ukUser = uk.id;
    guineaUser = gn.id;
    slUser = sl.id;
    districtAdmin = da.id;
    superAdmin = sa.id;

    ukToken = (await signInPassword(uk.email, uk.password)).session.access_token;
    guineaToken = (await signInPassword(gn.email, gn.password)).session.access_token;
    slToken = (await signInPassword(sl.email, sl.password)).session.access_token;

    const districtSession = await signInWithAal2(da.email, da.password);
    districtAdminAal2 = (await districtSession.client.auth.getSession()).data.session!.access_token;
    const superSession = await signInWithAal2(sa.email, sa.password);
    superAal2 = (await superSession.client.auth.getSession()).data.session!.access_token;
    superAal1 = (await signInPassword(sa.email, sa.password)).session.access_token;

    await admin
      .from("user_roles")
      .insert([
        { user_id: districtAdmin, role: "district_admin", chapter_id: districtId },
        { user_id: superAdmin, role: "super_admin" },
      ]);
    } catch (e) {
      setupError = e instanceof Error ? e : new Error(String(e));
      // Do not throw here: let beforeEach surface the failure per-test (fail loudly, no skips).
    }
  });

  beforeEach(() => {
    if (setupError) throw setupError;
  });

  afterAll(async () => {
    if (!admin) return;
    if (createdChapterId) {
      // Best effort: remove test chapter created by this run (audit row remains append-only).
      await admin.from("chapters").delete().eq("id", createdChapterId);
    }
    await cleanupTestRun(admin, runId);
  });

  it("keeps chapter writes closed to anon and authenticated clients", async () => {
    const attempt = await userClient(ukToken)
      .from("chapters")
      .insert({ name: "Unauthorised Chapter", region: "Region", branch_code: "BAD" });
    expect(attempt.error).not.toBeNull();

    const update = await userClient(ukToken)
      .from("chapters")
      .update({ name: "Renamed" })
      .eq("id", districtId);
    expect(update.error).not.toBeNull();

    const del = await userClient(ukToken).from("chapters").delete().eq("id", districtId);
    expect(del.error).not.toBeNull();
  });

  it("allows only super admins with AAL2 to create chapters, and audit-logs them", async () => {
    const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const code = `X${suffix}`.slice(0, 8);
    const name = `Test Chapter ${suffix}`;

    const deniedAnon = await anon.rpc("create_chapter", {
      p_name: name,
      p_region: "Diaspora",
      p_branch_code: code,
    });
    expect(deniedAnon.error).not.toBeNull();

    const deniedMember = await userClient(ukToken).rpc("create_chapter", {
      p_name: name,
      p_region: "Diaspora",
      p_branch_code: code,
    });
    expect(deniedMember.error).not.toBeNull();

    const deniedDistrict = await userClient(districtAdminAal2).rpc("create_chapter", {
      p_name: name,
      p_region: "Diaspora",
      p_branch_code: code,
    });
    expect(deniedDistrict.error).not.toBeNull();

    const deniedAal1 = await userClient(superAal1).rpc("create_chapter", {
      p_name: name,
      p_region: "Diaspora",
      p_branch_code: code,
    });
    expect(deniedAal1.error).not.toBeNull();

    const ok = await userClient(superAal2).rpc("create_chapter", {
      p_name: name,
      p_region: "Diaspora",
      p_branch_code: code,
      p_reason: "New diaspora city chapter",
    });
    expect(ok.error).toBeNull();
    expect(ok.data).toBeTruthy();
    createdChapterId = ok.data as string;

    const audit = await admin
      .from("audit_logs")
      .select("*")
      .eq("record_id", ok.data!)
      .eq("action", "chapter:INSERT");
    expect(audit.error).toBeNull();
    expect(audit.data!.length).toBe(1);
    expect(audit.data![0].actor_id).toBe(superAdmin);
    expect(audit.data![0].reason).toBe("New diaspora city chapter");
  });

  it("assigns International for +44 and +224 countries and 16 districts for Sierra Leone", async () => {
    for (const [token, user, country, photo] of [
      [ukToken, ukUser, "United Kingdom", `${ukUser}/passport.webp`],
      [guineaToken, guineaUser, "Guinea", `${guineaUser}/passport.webp`],
      [slToken, slUser, "Sierra Leone", `${slUser}/passport.webp`],
    ] as const) {
      expect(
        (
          await admin.storage
            .from("member-photos")
            .upload(photo, TINY_WEBP, { contentType: "image/webp", upsert: true })
        ).error,
      ).toBeNull();
      const rpc = await userClient(token).rpc("save_registration", {
        payload: {
          full_name: "Global Test Member",
          sex: "Female",
          category: "Ordinary",
          country_of_residence: country,
          residence_district: "Conakry",
          residence_region: "Conakry",
          chapter_id: country === "Sierra Leone" ? districtId : internationalId,
          area_zone: "Central",
          photo_path: photo,
          date_of_birth: "1992-05-04",
          terms: "true",
          privacy: "true",
          typed_name: "Global Test Member",
        },
        submit: true,
      });
      expect(rpc.error).toBeNull();
      const { data: profile } = await admin
        .from("profiles")
        .select("chapter_id,country_of_residence,residence_district,status")
        .eq("id", user)
        .single();
      expect(profile!.country_of_residence).toBe(country);
      expect(profile!.chapter_id).toBe(country === "Sierra Leone" ? districtId : internationalId);
      expect(profile!.status).toBe("PENDING");
      expect(profile!.residence_district).toBe("Conakry");
    }
  });

  it("rejects a Sierra Leone member who tries to join the International chapter", async () => {
    const rpc = await userClient(slToken).rpc("save_optional_profile", {
      payload: {
        country_of_residence: "Sierra Leone",
        chapter_id: internationalId,
      },
    });
    expect(rpc.error).not.toBeNull();

    const nonSl = await userClient(guineaToken).rpc("save_optional_profile", {
      payload: {
        country_of_residence: "United Kingdom",
        chapter_id: districtId,
      },
    });
    expect(nonSl.error).toBeNull();
    const { data: profile } = await admin
      .from("profiles")
      .select("chapter_id,country_of_residence")
      .eq("id", guineaUser)
      .single();
    expect(profile!.country_of_residence).toBe("United Kingdom");
    expect(profile!.chapter_id).toBe(internationalId);
  });

  it("prevents district admins from reading International members", async () => {
    const { data: asDistrict, error: err } = await userClient(districtAdminAal2)
      .from("profiles")
      .select("id,full_name,chapter_id")
      .eq("id", ukUser);
    expect(err).toBeNull();
    expect(asDistrict).toEqual([]);

    const { data: canAdmin } = await userClient(districtAdminAal2).rpc("can_admin", {
      c: internationalId,
    });
    expect(canAdmin).toBe(false);

    const { data: asSuper } = await userClient(superAal2)
      .from("profiles")
      .select("id,full_name,chapter_id")
      .eq("id", ukUser);
    expect(asSuper!.length).toBe(1);
    const { data: superCan } = await userClient(superAal2).rpc("can_admin", {
      c: internationalId,
    });
    expect(superCan).toBe(true);
  });
});
