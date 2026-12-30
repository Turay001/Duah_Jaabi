import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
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
  testPhone,
  testRunId,
} from "./helpers";

loadTestEnv();

const url = process.env.SUPABASE_URL ?? "";
const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? "";
const runId = testRunId();

function assertProjectGuard() {
  const missing = [
    ["SUPABASE_URL", process.env.SUPABASE_URL],
    ["SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY],
    ["SUPABASE_PUBLISHABLE_KEY", process.env.SUPABASE_PUBLISHABLE_KEY],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  expect(
    missing,
    "Supabase variables are required; set staging .env.local or local Supabase env",
  ).toEqual([]);
  assertSafeProjectTarget({ label: "Access-rule tests" });
}

function userClient(token: string) {
  return createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function anonClient() {
  return makeAnonClient();
}

// All profile columns introduced or aligned with docs/form-field-map.md.
const PROFILE_FIELDS = [
  "full_name",
  "other_names",
  "date_of_birth",
  "sex",
  "category",
  "chapter_id",
  "area_zone",
  "nationality",
  "alt_phone",
  "email",
  "occupation",
  "workplace",
  "work_address",
  "education_level",
  "skills",
  "languages",
  "heard_via",
  "position_held",
  "prior_fula_org",
  "prior_fula_org_name",
  "serve_areas",
  "reads_fulfulde",
  "directory_opt_in",
  "contact_visible",
  "phone",
  "photo_path",
  "paper_form_no",
  "paper_form_photo_path",
  "form_date",
  "guardian_name",
  "guardian_phone",
  "guardian_consent",
  "private_encrypted",
] as const;

const ENCRYPTED_KEYS = [
  "tribe_clan",
  "family",
  "marital_status",
  "spouse_name",
  "next_of_kin_name",
  "next_of_kin_phone",
  "next_of_kin_relationship",
  "next_of_kin_address",
  "birth_town",
  "birth_district",
  "birth_region",
  "birth_country",
  "address_line",
  "children_count",
  "father_name",
  "father_origin",
  "father_status",
  "mother_name",
  "mother_origin",
  "mother_status",
] as const;

const NEVER_PUBLIC_FIELDS = [
  "private_encrypted",
  "phone",
  "alt_phone",
  "email",
  "address_line",
  "birth_town",
  "birth_district",
  "birth_region",
  "birth_country",
  "guardian_name",
  "guardian_phone",
  "next_of_kin_name",
  "paper_form_no",
  "paper_form_photo_path",
  "form_date",
];

// Minimal valid WebP bytes (enough for storage; policy checks run before decoding).
const TINY_WEBP = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");

describe("access rules (real Supabase, local or staging)", () => {
  let admin: SupabaseClient;
  let chapterA: string;
  let chapterB: string;
  let userA: string;
  let userB: string;
  let adminA: string;
  let superAdmin: string;
  let superAal2: string;
  let adminAal2: string;
  let memberAToken: string;
  let adminAEmail = "";
  let adminAPassword = "";
  let superAdminEmail = "";
  let superAdminPassword = "";
  let anon: SupabaseClient;
  let setupError: Error | null = null;

  let photoA: string;
  let photoB: string;
  let paperA: string;
  let paperB: string;
  let phoneA: string;
  let phoneB: string;

  beforeAll(async () => {
    try {
      assertProjectGuard();
      admin = makeAdminClient();
      anon = anonClient();
      // Clean this run's marker before setup (no-op for fresh run IDs; useful for deterministic retries).
      await cleanupTestRun(admin, runId).catch(() => {});
      const chapters = await admin.from("chapters").select("id,name").order("name").limit(2);
    expect(chapters.error).toBeNull();
    chapterA = chapters.data![0].id;
    chapterB = chapters.data![1].id;

    const uA = await createTestUser(admin, { runId, label: "member-a" });
    const uB = await createTestUser(admin, { runId, label: "member-b" });
    const uAdmin = await createTestUser(admin, { runId, label: "district-admin" });
    const uSuper = await createTestUser(admin, { runId, label: "super-admin" });
    userA = uA.id;
    userB = uB.id;
    adminA = uAdmin.id;
    superAdmin = uSuper.id;
    phoneA = uA.phone;
    phoneB = uB.phone;
    adminAEmail = uAdmin.email;
    adminAPassword = uAdmin.password;
    superAdminEmail = uSuper.email;
    superAdminPassword = uSuper.password;

    photoA = `${userA}/passport.webp`;
    photoB = `${userB}/passport.webp`;
    paperA = `${userA}/signed.webp`;
    paperB = `${userB}/signed.webp`;

    const memberSession = await signInPassword(uA.email, uA.password);
    memberAToken = memberSession.session.access_token;

    const adminSession = await signInWithAal2(uAdmin.email, uAdmin.password);
    const { data: adminSessionData } = await adminSession.client.auth.getSession();
    adminAal2 = adminSessionData.session!.access_token;

    const superSession = await signInWithAal2(uSuper.email, uSuper.password);
    const { data: superSessionData } = await superSession.client.auth.getSession();
    superAal2 = superSessionData.session!.access_token;

    const update = await admin
      .from("profiles")
      .update({
        full_name: "Member A",
        phone: phoneA,
        chapter_id: chapterA,
        sex: "Male",
        area_zone: "A",
        status: "PENDING",
        photo_path: photoA,
        nationality: "Sierra Leonean",
        alt_phone: testPhone(runId, "member-a-alt"),
        email: "a@example.test",
        workplace: "A Workshop",
        work_address: "A Work Address",
        position_held: "Treasurer",
        prior_fula_org: true,
        prior_fula_org_name: "Old Fula Group",
        serve_areas: ["Culture", "Youth"],
        reads_fulfulde: true,
        heard_via: "Friend",
        other_names: "Alias A",
        education_level: "Secondary",
        skills: ["Tailoring"],
        languages: ["Fulfulde", "English"],
        paper_form_no: "PF-001",
        paper_form_photo_path: paperA,
        form_date: "2026-12-01",
        private_encrypted: "ciphertext-a",
      })
      .eq("id", userA);
    expect(update.error).toBeNull();

    const updateB = await admin
      .from("profiles")
      .update({
        full_name: "Member B",
        phone: phoneB,
        chapter_id: chapterB,
        sex: "Female",
        area_zone: "B",
        status: "PENDING",
        photo_path: photoB,
        paper_form_no: "PF-002",
        paper_form_photo_path: paperB,
        form_date: "2026-12-02",
        nationality: "Guinean",
        workplace: "B Workshop",
        private_encrypted: "ciphertext-b",
      })
      .eq("id", userB);
    expect(updateB.error).toBeNull();

    await admin.from("user_roles").delete().eq("user_id", adminA);
    expect(
      (
        await admin
          .from("user_roles")
          .insert({ user_id: adminA, role: "district_admin", chapter_id: chapterA })
      ).error,
    ).toBeNull();
    await admin.from("user_roles").delete().eq("user_id", superAdmin);
    expect(
      (await admin.from("user_roles").insert({ user_id: superAdmin, role: "super_admin" })).error,
    ).toBeNull();

    // Seed real storage objects owned by the respective member folders.
    for (const objectPath of [photoA, photoB]) {
      expect(
        (
          await admin.storage
            .from("member-photos")
            .upload(objectPath, TINY_WEBP, { contentType: "image/webp", upsert: true })
        ).error,
      ).toBeNull();
    }
    for (const objectPath of [paperA, paperB]) {
      expect(
        (
          await admin.storage
            .from("paper-forms")
            .upload(objectPath, TINY_WEBP, { contentType: "image/webp", upsert: true })
        ).error,
      ).toBeNull();
    }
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
    // Clean up only this run's marked test users/data. Append-only audit/consent rows remain by design.
    await cleanupTestRun(admin, runId);
  });

  it("fails loudly when Supabase env is missing or points to an unsafe hosted project", () => {
    assertProjectGuard();
    expect(process.env.SUPABASE_URL).toBeTruthy();
    expect(() =>
      assertSafeProjectTarget({
        url: "https://blockedref.supabase.co",
        allowedRef: "allowedref",
        blockedRef: "blockedref",
        label: "Test guard",
      }),
    ).toThrow(/blocked production project ref/i);
    expect(() =>
      assertSafeProjectTarget({
        url: "https://other.supabase.co",
        allowedRef: "allowedref",
        blockedRef: "blockedref",
        label: "Test guard",
      }),
    ).toThrow(/does not match SUPABASE_PROJECT_REF_ALLOWED/i);
  });

  it("has private storage buckets for both member photos and paper forms", async () => {
    const photoUrl = await anon.storage.from("member-photos").createSignedUrl(photoA, 60);
    expect(photoUrl.error).not.toBeNull();
    const paperUrl = await anon.storage.from("paper-forms").createSignedUrl(paperA, 60);
    expect(paperUrl.error).not.toBeNull();
    const publicGet = await fetch(`${url}/storage/v1/object/public/paper-forms/${paperA}`);
    expect(publicGet.status).not.toBe(200);
    const publicPhoto = await fetch(`${url}/storage/v1/object/public/member-photos/${photoA}`);
    expect(publicPhoto.status).not.toBe(200);
  });

  describe("per-field profile visibility", () => {
    it("member A can read every own field", async () => {
      const c = userClient(memberAToken);
      const { data, error } = await c
        .from("profiles")
        .select(PROFILE_FIELDS.join(","))
        .eq("id", userA)
        .single();
      expect(error).toBeNull();
      expect(data!.full_name).toBe("Member A");
      expect(data!.nationality).toBe("Sierra Leonean");
    });

    for (const field of PROFILE_FIELDS) {
      it(`another member cannot read ${field}`, async () => {
        const c = userClient(memberAToken);
        const { data } = await c.from("profiles").select(field).eq("id", userB);
        expect(data ?? []).toHaveLength(0);
      });

      it(`another chapter's admin cannot read ${field}`, async () => {
        const c = userClient(adminAal2);
        const { data } = await c.from("profiles").select(field).eq("id", userB);
        expect(data ?? []).toHaveLength(0);
      });
    }

    it("chapter A admin can read chapter A member public and private fields", async () => {
      const c = userClient(adminAal2);
      const { data, error } = await c
        .from("profiles")
        .select("full_name,nationality,private_encrypted")
        .eq("id", userA)
        .single();
      expect(error).toBeNull();
      expect(data!.full_name).toBe("Member A");
      expect(data!.private_encrypted).toBe("ciphertext-a");
    });
  });

  describe("storage policies", () => {
    it("a member reads only their own member photo and no paper form photos", async () => {
      const c = userClient(memberAToken);
      const own = await c.storage.from("member-photos").createSignedUrl(photoA, 60);
      expect(own.error).toBeNull();
      expect(own.data?.signedUrl).toBeTruthy();

      const other = await c.storage.from("member-photos").createSignedUrl(photoB, 60);
      expect(other.error).not.toBeNull();

      const ownPaper = await c.storage.from("paper-forms").createSignedUrl(paperA, 60);
      expect(ownPaper.error).not.toBeNull();
      const otherPaper = await c.storage.from("paper-forms").createSignedUrl(paperB, 60);
      expect(otherPaper.error).not.toBeNull();

      const listPhotos = await c.storage.from("member-photos").list(userA);
      expect((listPhotos.data ?? []).map((x) => x.name)).toContain("passport.webp");
      const listPapers = await c.storage.from("paper-forms").list();
      expect(listPapers.data ?? []).toHaveLength(0);
    });

    it("chapter A admin reads chapter A photos only, including paper form photos", async () => {
      const c = userClient(adminAal2);
      const ownPhoto = await c.storage.from("member-photos").createSignedUrl(photoA, 60);
      expect(ownPhoto.error).toBeNull();
      const ownPaper = await c.storage.from("paper-forms").createSignedUrl(paperA, 60);
      expect(ownPaper.error).toBeNull();

      const otherPhoto = await c.storage.from("member-photos").createSignedUrl(photoB, 60);
      expect(otherPhoto.error).not.toBeNull();
      const otherPaper = await c.storage.from("paper-forms").createSignedUrl(paperB, 60);
      expect(otherPaper.error).not.toBeNull();
    });

    it("anonymous users read nothing from either bucket", async () => {
      expect(
        (await anon.storage.from("member-photos").createSignedUrl(photoA, 60)).error,
      ).not.toBeNull();
      expect(
        (await anon.storage.from("paper-forms").createSignedUrl(paperA, 60)).error,
      ).not.toBeNull();
      expect((await anon.storage.from("member-photos").list()).data ?? []).toHaveLength(0);
      expect((await anon.storage.from("paper-forms").list()).data ?? []).toHaveLength(0);
    });

    it("uploads outside the member own folder are refused", async () => {
      const c = userClient(memberAToken);
      const tag = crypto.randomUUID();
      const otherFolder = await c.storage
        .from("member-photos")
        .upload(`${userB}/intruder-${tag}.webp`, TINY_WEBP, { contentType: "image/webp" });
      expect(otherFolder.error).not.toBeNull();
      const paperUpload = await c.storage
        .from("paper-forms")
        .upload(`${userA}/signed-${tag}.webp`, TINY_WEBP, { contentType: "image/webp" });
      expect(paperUpload.error).not.toBeNull();
      const ownFolder = await c.storage
        .from("member-photos")
        .upload(`${userA}/self-${tag}.webp`, TINY_WEBP, { contentType: "image/webp" });
      expect(ownFolder.error).toBeNull();
    });

    it("chapter A admin cannot upload paper form photos for a chapter B member", async () => {
      const c = userClient(adminAal2);
      const tag = crypto.randomUUID();
      const denied = await c.storage
        .from("paper-forms")
        .upload(`${userB}/signed-by-a-${tag}.webp`, TINY_WEBP, { contentType: "image/webp" });
      expect(denied.error).not.toBeNull();
      const allowed = await c.storage
        .from("paper-forms")
        .upload(`${userA}/signed-by-a-${tag}.webp`, TINY_WEBP, { contentType: "image/webp" });
      expect(allowed.error).toBeNull();
    });
  });

  describe("role, AAL2 and RPC enforcement", () => {
    it("a member cannot change their own role by writing to user_roles", async () => {
      const c = userClient(memberAToken);
      const insert = await c.from("user_roles").insert({ user_id: userA, role: "super_admin" });
      expect(insert.error).not.toBeNull();
      // UPDATE/DELETE have no write policy, so PostgreSQL affects zero rows (204) rather than throwing.
      await c
        .from("user_roles")
        .update({ role: "district_admin", chapter_id: chapterB })
        .eq("user_id", userA);
      await c.from("user_roles").delete().eq("user_id", userA);
      const { data } = await admin
        .from("user_roles")
        .select("role,chapter_id")
        .eq("user_id", userA);
      expect(data?.map((r) => r.role)).toEqual(["member"]);
      expect(data?.[0].chapter_id).toBeNull();
    });

    it("a member cannot call admin RPCs", async () => {
      const c = userClient(memberAToken);
      expect(
        (await c.rpc("set_user_role", { target_user: userA, new_role: "super_admin" })).error,
      ).not.toBeNull();
      expect(
        (await c.rpc("process_deletion_request", { target_member: userA })).error,
      ).not.toBeNull();
      expect(
        (await c.rpc("complete_walk_in_registration", { payload: { member_id: userA } })).error,
      ).not.toBeNull();
      expect(
        (
          await c.rpc("approve_member", {
            mid: userA,
            cid: crypto.randomUUID(),
            hash: "a".repeat(64),
          })
        ).error,
      ).not.toBeNull();
      expect(
        (await c.rpc("admin_member_action", { mid: userA, action: "reject", reason: "No" })).error,
      ).not.toBeNull();
      expect((await c.rpc("admin_growth")).error).not.toBeNull();
      expect(
        (await c.rpc("set_member_status", { mid: userA, new_status: "APPROVED", reason: "Test" }))
          .error,
      ).not.toBeNull();
    });

    it("a district admin without AAL2 cannot call admin RPCs", async () => {
      const session = await signInPassword(adminAEmail, adminAPassword);
      const c = userClient(session.session.access_token);
      expect((await c.rpc("admin_growth")).error).not.toBeNull();
      expect(
        (await c.rpc("set_user_role", { target_user: userA, new_role: "super_admin" })).error,
      ).not.toBeNull();
      expect(
        (await c.rpc("process_deletion_request", { target_member: userA })).error,
      ).not.toBeNull();
      expect(
        (await c.rpc("complete_walk_in_registration", { payload: { member_id: userA } })).error,
      ).not.toBeNull();
      expect(
        (
          await c.rpc("approve_member", {
            mid: userA,
            cid: crypto.randomUUID(),
            hash: "a".repeat(64),
          })
        ).error,
      ).not.toBeNull();
    });

    it("a district admin with AAL2 still cannot call super-admin-only or walk-in RPCs", async () => {
      const c = userClient(adminAal2);
      expect(
        (await c.rpc("set_user_role", { target_user: userA, new_role: "super_admin" })).error,
      ).not.toBeNull();
      expect(
        (await c.rpc("process_deletion_request", { target_member: userA })).error,
      ).not.toBeNull();
      // Walk-in completion for a member in another chapter is denied by chapter scope
      expect(
        (
          await c.rpc("complete_walk_in_registration", {
            payload: {
              member_id: userB,
              chapter_id: chapterB,
              full_name: "X",
              sex: "Male",
              phone: "+23270000022",
              photo_path: photoB,
              paper_form_no: "P",
              paper_form_photo_path: paperB,
            },
          })
        ).error,
      ).not.toBeNull();
    });

    it("a super admin without AAL2 cannot call role or deletion RPCs", async () => {
      const session = await signInPassword(superAdminEmail, superAdminPassword);
      const c = userClient(session.session.access_token);
      expect(
        (await c.rpc("set_user_role", { target_user: userA, new_role: "mentor" })).error,
      ).not.toBeNull();
      expect(
        (await c.rpc("process_deletion_request", { target_member: userA })).error,
      ).not.toBeNull();
    });

    it("contact check and password reset RPCs require AAL2 and chapter scope", async () => {
      const noAalSession = await signInPassword(adminAEmail, adminAPassword);
      const noAal = userClient(noAalSession.session.access_token);
      expect(
        (await noAal.rpc("mark_contact_checked", { mid: userB, note: "Called number" } as any))
          .error,
      ).not.toBeNull();
      expect(
        (
          await noAal.rpc("log_admin_password_reset", {
            target_member: userB,
            note: "Reset",
          } as any)
        ).error,
      ).not.toBeNull();

      const otherChapter = userClient(adminAal2);
      expect(
        (
          await otherChapter.rpc("mark_contact_checked", {
            mid: userB,
            note: "Called number",
          } as any)
        ).error,
      ).not.toBeNull();
      expect(
        (
          await otherChapter.rpc("log_admin_password_reset", {
            target_member: userB,
            note: "Reset",
          } as any)
        ).error,
      ).not.toBeNull();

      const member = userClient(memberAToken);
      expect(
        (await member.rpc("mark_contact_checked", { mid: userA, note: "x" } as any)).error,
      ).not.toBeNull();
      expect(
        (await member.rpc("log_admin_password_reset", { target_member: userA, note: "x" } as any))
          .error,
      ).not.toBeNull();
    });

    it("a super admin with AAL2 can manage roles and process deletion, clearing new fields", async () => {
      const c = userClient(superAal2);
      expect(
        (await c.rpc("set_user_role", { target_user: userB, new_role: "mentor" })).error,
      ).toBeNull();
      const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", userB);
      expect(roles?.map((r) => r.role)).toContain("mentor");
      expect(
        (await c.rpc("set_user_role", { target_user: userB, new_role: "member" })).error,
      ).toBeNull();

      expect((await c.rpc("process_deletion_request", { target_member: userA })).error).toBeNull();
      const { data: cleared } = await admin
        .from("profiles")
        .select(
          "full_name,phone,private_encrypted,alt_phone,email,workplace,work_address,position_held,prior_fula_org,prior_fula_org_name,serve_areas,reads_fulfulde,nationality,paper_form_no,paper_form_photo_path,form_date,guardian_name,guardian_phone",
        )
        .eq("id", userA)
        .single();
      expect(cleared!.full_name).toBe("Deleted member");
      expect(cleared!.phone).toBe("");
      expect(cleared!.private_encrypted).toBeNull();
      expect(cleared!.alt_phone).toBeNull();
      expect(cleared!.email).toBeNull();
      expect(cleared!.workplace).toBeNull();
      expect(cleared!.position_held).toBeNull();
      expect(cleared!.prior_fula_org).toBeNull();
      expect(cleared!.serve_areas).toEqual([]);
      expect(cleared!.reads_fulfulde).toBeNull();
      expect(cleared!.nationality).toBeNull();
      expect(cleared!.paper_form_no).toBeNull();
      expect(cleared!.paper_form_photo_path).toBeNull();
      expect(cleared!.form_date).toBeNull();
      expect(cleared!.guardian_name).toBeNull();
    });
  });

  describe("public verification and append-only records", () => {
    it("verify_membership returns only name/photo/chapter/category/status for ACTIVE, REVOKED and SUSPENDED", async () => {
      const created = await createTestUser(admin, { runId, label: "verify-member" });
      const uid = created.id;
      await admin
        .from("profiles")
        .update({
          full_name: "Verify Me",
          phone: "+23270000031",
          chapter_id: chapterA,
          sex: "Male",
          area_zone: "A",
          status: "APPROVED",
          photo_path: photoA,
          nationality: "Sierra Leonean",
          alt_phone: "+23270000098",
          email: "verify@example.test",
          guardian_name: "Guardian Secret",
          private_encrypted: "ciphertext-verify",
        })
        .eq("id", uid);
      expect((await admin.from("membership_cards").delete().eq("member_id", uid)).error).toBeNull();
      const cardId = crypto.randomUUID();
      const hash = crypto.randomBytes(32).toString("hex");
      expect(
        (
          await admin
            .from("membership_cards")
            .insert({
              id: cardId,
              member_id: uid,
              membership_id: `DJ-TST-${cardId.slice(0, 8)}`,
              token_hash: hash,
            })
        ).error,
      ).toBeNull();

      const ok = await anon.rpc("verify_membership", { hash });
      expect(ok.error).toBeNull();
      const row: any = ok.data?.[0];
      expect(Object.keys(row).sort()).toEqual([
        "category",
        "chapter",
        "full_name",
        "photo_path",
        "status",
      ]);
      expect(row.status).toBe("ACTIVE");
      for (const forbidden of NEVER_PUBLIC_FIELDS) expect(row).not.toHaveProperty(forbidden);

      // REVOKED
      await admin
        .from("membership_cards")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", cardId);
      expect((await anon.rpc("verify_membership", { hash })).data?.[0]?.status).toBe("REVOKED");

      // SUSPENDED (same card, reinstated; one card per member by unique constraint)
      expect(
        (await admin.from("membership_cards").update({ revoked_at: null }).eq("id", cardId)).error,
      ).toBeNull();
      await admin.from("profiles").update({ status: "SUSPENDED" }).eq("id", uid);
      expect((await anon.rpc("verify_membership", { hash })).data?.[0]?.status).toBe("SUSPENDED");
      await admin.from("profiles").update({ status: "APPROVED" }).eq("id", uid);
    });

    it("audit_logs and consent_records are append-only", async () => {
      const { data: logs } = await admin.from("audit_logs").select("id").limit(1);
      if (logs?.length) {
        expect(
          (await admin.from("audit_logs").update({ action: "tampered" }).eq("id", logs[0].id))
            .error,
        ).not.toBeNull();
        expect((await admin.from("audit_logs").delete().eq("id", logs[0].id)).error).not.toBeNull();
      }
      const { data: consents } = await admin.from("consent_records").select("id").limit(1);
      if (consents?.length) {
        expect(
          (
            await admin
              .from("consent_records")
              .update({ typed_name: "tampered" })
              .eq("id", consents[0].id)
          ).error,
        ).not.toBeNull();
        expect(
          (await admin.from("consent_records").delete().eq("id", consents[0].id)).error,
        ).not.toBeNull();
      }
    });
  });
});

describe("source-level privacy rules", () => {
  const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), "utf8");

  it("writes encrypted fields only through server-side encryption and never sends plaintext to non-owners", () => {
    const serverFn = read("src/lib/member-api.functions.ts");
    const membershipServer = read("src/lib/membership.server.ts");
    expect(membershipServer).toContain("AES-GCM");
    expect(membershipServer).toContain("export async function encryptPrivate");
    expect(serverFn).toContain("encryptPrivate(");
    expect(serverFn).toContain("decryptPrivate(profile.private_encrypted)");
    const encStart = serverFn.search(/const\s+encrypted\s*=\s*await\s+encryptPrivate\(/);
    const encryptedPayload = encStart >= 0 ? serverFn.slice(encStart) : "";
    for (const key of ENCRYPTED_KEYS) {
      expect(serverFn, `${key} must be in the server input schema`).toMatch(
        new RegExp(`\\b${key}\\s*:\\s*z\\.`),
      );
      expect(encryptedPayload, `${key} must be encrypted server-side`).toContain(key);
    }

    // Browser code never queries profiles or handles the ciphertext column directly.
    const browserFiles: string[] = [];
    for (const dir of ["src/components", "src/routes"]) {
      const walk = (d: string) => {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
          const full = path.join(d, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (/\.(ts|tsx)$/.test(entry.name)) browserFiles.push(full);
        }
      };
      walk(path.resolve(process.cwd(), dir));
    }
    for (const file of browserFiles) {
      const src = read(file);
      expect(src, `direct profiles query in browser file ${file}`).not.toMatch(
        /from\(['"]profiles['"]\)/,
      );
      expect(src, `ciphertext column in browser file ${file}`).not.toContain("private_encrypted");
      // Admin and public verification views must not reference encrypted field identifiers.
      if (/admin|verify|directory|card/i.test(file)) {
        for (const key of ENCRYPTED_KEYS) {
          expect(src, `${key} leaked into ${file}`).not.toMatch(
            new RegExp(`(^|[^A-Za-z_])${key}\\s*:`),
          );
        }
      }
    }
  });

  it("uses explicit column lists on profiles in admin list and public verification paths", () => {
    const serverFn = read("src/lib/member-api.functions.ts");
    const norm = serverFn.replace(/\s+/g, "");
    const queries =
      serverFn.match(/from\((?:"|')profiles(?:"|')\)\s*\.select\([^)]*\)[\s\S]{0,220}/g) ?? [];
    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) {
      const q = query.replace(/\s+/g, "");
      if (/select\((?:"|')\*(?:"|')\)/.test(q)) {
        // select('*') is allowed only when scoped to the signed-in owner's own row.
        expect(q, `unscoped select('*') on profiles`).toMatch(
          /\.eq\((?:"|')id(?:"|'),context\.userId\)/,
        );
      }
    }
    expect(norm).toContain(
      "select(\"id,full_name,phone,sex,category,status,rejection_reason,chapter_id,area_zone,paper_form_no,contact_checked_at,contact_check_note,password_change_required,created_at,chapters(name),membership_cards(id,membership_id,revoked_at)\"".replace(
        /\s+/g,
        "",
      ),
    );
  });

  it("does not expose private fields in the public verify server function", () => {
    const fn = read("src/lib/member-api.functions.ts");
    const start = fn.indexOf("export const verifyCard");
    const end = fn.indexOf("const optionalSchema", start);
    const verify = fn.slice(start, end).replace(/\s+/g, "");
    expect(verify).toContain("name:row.full_name");
    expect(verify).toContain("chapter:row.chapter");
    expect(verify).toContain("category:row.category");
    expect(verify).toContain("status:row.status");
    expect(verify).toContain("photoUrl");
    for (const forbidden of [...NEVER_PUBLIC_FIELDS, ...ENCRYPTED_KEYS]) {
      expect(verify, `${forbidden} referenced in verifyCard`).not.toContain(forbidden);
    }
  });

  it("returns own decrypted private fields in exportMyData and removes the ciphertext column", () => {
    const fn = read("src/lib/member-api.functions.ts");
    const start = fn.indexOf("export const exportMyData");
    const end = fn.indexOf("export const requestDeletion", start);
    const exp = fn.slice(start, end).replace(/\s+/g, "");
    expect(exp).toContain("constprivateFields=awaitdecryptPrivate(profile.private_encrypted)");
    expect(exp).toContain("const{private_encrypted,...safe}=profile");
    expect(exp).toContain("return{profile:safe,privateFields,consents,card}");
  });
});
