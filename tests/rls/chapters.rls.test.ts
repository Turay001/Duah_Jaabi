import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const jwtSecret = process.env.SUPABASE_JWT_SECRET;

function assertLocalEnv() {
  const missing = [
    ["SUPABASE_URL", url],
    ["SUPABASE_SERVICE_ROLE_KEY", serviceKey],
    ["SUPABASE_PUBLISHABLE_KEY", anonKey],
    ["SUPABASE_JWT_SECRET", jwtSecret],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  expect(missing, "Local Supabase variables are required").toEqual([]);
  expect(["127.0.0.1", "localhost"], "May only target local Supabase").toContain(
    new URL(url!).hostname,
  );
}

function jwt(
  sub: string,
  role: "authenticated" | "anon" = "authenticated",
  extra: Record<string, unknown> = {},
) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: "supabase-demo",
      role,
      sub,
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
      ...extra,
    }),
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", jwtSecret!)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function userClient(token: string) {
  return createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const TINY_WEBP = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");

describe("global chapters and registration (real local Supabase)", () => {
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

  const mkUser = async (phone: string) => {
    const { data, error } = await admin.auth.admin.createUser({ phone, phone_confirm: true });
    if (error) {
      const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const existing = list?.users?.find((u: any) => u.phone === phone);
      if (!existing) throw error;
      return existing.id as string;
    }
    return data.user!.id;
  };

  beforeAll(async () => {
    assertLocalEnv();
    admin = createClient(url!, serviceKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    anon = userClient(jwt("00000000-0000-0000-0000-000000000000", "anon"));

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

    ukUser = await mkUser("+447700900041");
    guineaUser = await mkUser("+224601000042");
    slUser = await mkUser("+23270000043");
    districtAdmin = await mkUser("+23270000044");
    superAdmin = await mkUser("+23270000045");

    ukToken = jwt(ukUser);
    guineaToken = jwt(guineaUser);
    slToken = jwt(slUser);
    districtAdminAal2 = jwt(districtAdmin, "authenticated", { aal: "aal2" });
    superAal2 = jwt(superAdmin, "authenticated", { aal: "aal2" });
    superAal1 = jwt(superAdmin);

    await admin
      .from("user_roles")
      .insert([
        { user_id: districtAdmin, role: "district_admin", chapter_id: districtId },
        { user_id: superAdmin, role: "super_admin" },
      ]);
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
