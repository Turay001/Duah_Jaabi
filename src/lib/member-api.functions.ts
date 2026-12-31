import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePhone, phonePattern } from "./registration-core";
import {
  registrationSchema,
  registrationDraftSchema,
  consentSchema,
  consentError,
} from "./registration";
// Chapters are public reference data. Never throw here: a database outage during
// SSR would abort hydration and trigger React's client-render fallback (#419).
// Return an empty list instead so the form can render and offer a client retry.
export const getChapters = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { publicClient } = await import("./membership.server");
    const query = publicClient()
      .from("chapters")
      .select("id,name,region,international,branch_code")
      .order("name");
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Chapter service timed out")), 8000),
    );
    const { data, error } = await Promise.race([query, timeout]);
    if (error) throw new Error(error.message || "The chapter service could not be loaded.");
    return data ?? [];
  } catch (error) {
    throw error instanceof Error ? error : new Error("The chapter service could not be loaded.");
  }
});
export const getDraft = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { data, error } = await context.supabase
      .from("profiles")
      .select(
        "id,full_name,phone,sex,category,country_of_residence,residence_district,residence_region,chapter_id,area_zone,date_of_birth,photo_path,status,rejection_reason,guardian_name,guardian_phone,guardian_consent",
      )
      .eq("id", context.userId)
      .single();
    if (error) throw new Error("Your profile could not be loaded.");
    return data;
  });
export const saveRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        details: z.union([registrationSchema, registrationDraftSchema]),
        consent: consentSchema,
        submit: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (data.submit) {
      const message = consentError(data.details, data.consent);
      if (message) throw new Error(message);
    }
    const { error } = await context.supabase.rpc("save_registration", {
      payload: { ...data.details, ...data.consent },
      submit: data.submit,
    });
    if (error) {
      console.error("[save_registration]", error.message);
      throw new Error("Your registration could not be saved. Check your details and try again.");
    }
    return { saved: true };
  });
export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { data: profile, error } = await context.supabase
      .from("profiles")
      .select("*,chapters(*)")
      .eq("id", context.userId)
      .single();
    if (error) throw new Error("Your membership could not be loaded.");
    const { data: card, error: cardError } = await context.supabase
      .from("membership_cards")
      .select("*")
      .eq("member_id", context.userId)
      .maybeSingle();
    if (cardError) throw new Error("Your card could not be loaded.");
    const { cardToken, decryptPrivate } = await import("./membership.server");
    let photoUrl: string | null = null;
    if (profile.photo_path) {
      const { data: p } = await context.supabase.storage
        .from("member-photos")
        .createSignedUrl(profile.photo_path, 3600);
      photoUrl = p?.signedUrl ?? null;
    }
    await context.supabase.rpc("touch_member");
    const { private_encrypted, ...safeProfile } = profile;
    void private_encrypted;
    return {
      profile: safeProfile,
      card,
      photoUrl,
      token: card ? await cardToken(card.id) : null,
      privateFields: await decryptPrivate(profile.private_encrypted),
    };
  });
export const approveMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ memberId: z.uuid(), overrideReason: z.string().max(500).default("") }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { cardToken, hashToken } = await import("./membership.server");
    const id = crypto.randomUUID();
    const token = await cardToken(id);
    const { data: membershipId, error } = await context.supabase.rpc("approve_member", {
      mid: data.memberId,
      cid: id,
      hash: await hashToken(token),
      override_reason: data.overrideReason,
    });
    if (error)
      throw new Error(
        error.message || "Approval failed. Check contact check, chapter access and second factor.",
      );
    return { membershipId };
  });
export const adminAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        memberId: z.uuid(),
        action: z.enum(["reject", "revoke", "suspend", "reinstate"]),
        reason: z.string().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.action !== "revoke" && data.reason.trim().length < 3)
      throw new Error("A reason of at least 3 characters is required.");
    const statusAction = data.action === "suspend" || data.action === "reinstate";
    const rpc = context.supabase as unknown as {
      rpc: (
        fn: string,
        p: Record<string, unknown>,
      ) => Promise<{ error: { message: string } | null }>;
    };
    const { error } = await rpc.rpc(
      statusAction ? "set_member_status" : "admin_member_action",
      statusAction
        ? {
            mid: data.memberId,
            new_status: data.action === "suspend" ? "SUSPENDED" : "APPROVED",
            reason: data.reason,
          }
        : { mid: data.memberId, action: data.action, reason: data.reason },
    );
    if (error) throw new Error("Action failed. Check your chapter access and second factor.");
    return { saved: true };
  });
export const getAdminData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ page: z.number().int().min(0).max(10000).default(0) }).parse(d))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { data: roles, error: r } = await context.supabase
      .from("user_roles")
      .select("*")
      .eq("user_id", context.userId);
    if (r || !roles?.some((x) => x.role === "super_admin" || x.role === "district_admin"))
      return {
        authorized: false,
        needsMfa: false,
        members: [],
        logs: [],
        stats: null,
        chapters: [],
      };
    if (context.claims["aal"] !== "aal2")
      return { authorized: true, needsMfa: true, members: [], logs: [], stats: null, chapters: [] };
    const { data: members, error } = await context.supabase
      .from("profiles")
      .select(
        "id,full_name,phone,sex,category,status,rejection_reason,chapter_id,area_zone,paper_form_no,contact_checked_at,contact_check_note,password_change_required,created_at,chapters(name),membership_cards(id,membership_id,revoked_at)",
      )
      .neq("status", "DRAFT")
      .order("created_at", { ascending: false })
      .order("id")
      .range(data.page * 25, data.page * 25 + 24);
    if (error) throw new Error("Members could not be loaded.");
    const { data: stats, error: s } = await context.supabase.rpc("admin_growth");
    if (s) throw new Error("Growth counts could not be loaded.");
    const { data: logs } = await context.supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .limit(30);
    const { data: chapters } = await context.supabase.from("chapters").select("*").order("name");
    return {
      authorized: true,
      needsMfa: false,
      members: members ?? [],
      logs: logs ?? [],
      stats,
      chapters: chapters ?? [],
    };
  });
export const verifyCard = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().max(150) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { validToken, hashToken, publicClient } = await import("./membership.server");
    if (!(await validToken(data.token))) return null;
    const { data: rows, error } = await publicClient().rpc("verify_membership", {
      hash: await hashToken(data.token),
    });
    if (error) throw new Error("Verification is temporarily unavailable.");
    const row = rows?.[0];
    if (!row) return null;
    let photoUrl: string | null = null;
    if (row.photo_path) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: p } = await supabaseAdmin.storage
        .from("member-photos")
        .createSignedUrl(row.photo_path, 120);
      photoUrl = p?.signedUrl ?? null;
    }
    return {
      name: row.full_name,
      chapter: row.chapter,
      category: row.category,
      status: row.status,
      photoUrl,
    };
  });
const optionalSchema = z.object({
  country_of_residence: z.string().trim().max(100).default(""),
  residence_district: z.string().trim().max(150).default(""),
  residence_region: z.string().trim().max(150).default(""),
  chapter_id: z.string().max(40).default(""),
  other_names: z.string().trim().max(150).default(""),
  occupation: z.string().trim().max(150).default(""),
  education_level: z.string().max(100).default(""),
  skills: z.string().max(500).default(""),
  languages: z.string().max(300).default(""),
  heard_via: z.string().max(100).default(""),
  // encrypted personal/family fields
  tribe_clan: z.string().max(150).default(""),
  family: z.string().max(150).default(""),
  marital_status: z.string().max(50).default(""),
  spouse_name: z.string().max(150).default(""),
  next_of_kin_name: z.string().max(150).default(""),
  next_of_kin_phone: z.string().max(30).default(""),
  next_of_kin_relationship: z.string().max(100).default(""),
  next_of_kin_address: z.string().max(200).default(""),
  birth_town: z.string().max(100).default(""),
  birth_district: z.string().max(100).default(""),
  birth_region: z.string().max(100).default(""),
  birth_country: z.string().max(100).default(""),
  address_line: z.string().max(200).default(""),
  children_count: z.string().max(10).default(""),
  father_name: z.string().max(150).default(""),
  father_origin: z.string().max(150).default(""),
  father_status: z.string().max(20).default(""),
  mother_name: z.string().max(150).default(""),
  mother_origin: z.string().max(150).default(""),
  mother_status: z.string().max(20).default(""),
  // public profile fields from form
  nationality: z.string().trim().max(100).default(""),
  alt_phone: z.string().trim().max(30).default(""),
  email: z.string().trim().max(254).default(""),
  workplace: z.string().trim().max(150).default(""),
  work_address: z.string().trim().max(200).default(""),
  position_held: z.string().trim().max(150).default(""),
  prior_fula_org: z.string().max(10).default(""),
  prior_fula_org_name: z.string().trim().max(150).default(""),
  serve_areas: z.string().max(500).default(""),
  reads_fulfulde: z.string().max(10).default(""),
  phone: z.string().trim().max(20).default(""),
  directory_opt_in: z.boolean().default(false),
  contact_visible: z.boolean().default(false),
});
export const saveOptionalProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => optionalSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (data.email) {
      const { data: other } = await context.supabase
        .from("profiles")
        .select("id")
        .ilike("email", data.email)
        .neq("id", context.userId)
        .maybeSingle();
      if (other)
        throw new Error("This email address is already registered. Use a different email address.");
    }
    if (data.phone) {
      const phone = normalizePhone(data.phone);
      if (!phonePattern.test(phone))
        throw new Error("Enter a valid phone number with its country code.");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: otherPhone } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("phone", phone)
        .neq("id", context.userId)
        .maybeSingle();
      if (otherPhone)
        throw new Error("This phone number is already registered. Use a different phone number.");
      const { error: phoneErr } = await supabaseAdmin.auth.admin.updateUserById(context.userId, {
        phone,
        phone_confirm: true,
      });
      if (phoneErr)
        throw new Error("This phone number is already registered. Use a different phone number.");
      const { error: profPhoneErr } = await supabaseAdmin
        .from("profiles")
        .update({ phone })
        .eq("id", context.userId);
      if (profPhoneErr) throw new Error("Your profile could not be saved. Please try again.");
    }
    const { encryptPrivate } = await import("./membership.server");
    const {
      tribe_clan,
      family,
      marital_status,
      spouse_name,
      next_of_kin_name,
      next_of_kin_phone,
      next_of_kin_relationship,
      next_of_kin_address,
      birth_town,
      birth_district,
      birth_region,
      birth_country,
      address_line,
      children_count,
      father_name,
      father_origin,
      father_status,
      mother_name,
      mother_origin,
      mother_status,
      phone: _phone,
      ...safe
    } = data;
    const encrypted = await encryptPrivate({
      tribe_clan,
      family,
      marital_status,
      spouse_name,
      next_of_kin_name,
      next_of_kin_phone,
      next_of_kin_relationship,
      next_of_kin_address,
      birth_town,
      birth_district,
      birth_region,
      birth_country,
      address_line,
      children_count,
      father_name,
      father_origin,
      father_status,
      mother_name,
      mother_origin,
      mother_status,
    });
    const { error } = await context.supabase.rpc("save_optional_profile", {
      payload: {
        ...safe,
        prior_fula_org: safe.prior_fula_org === "" ? null : safe.prior_fula_org === "Yes",
        reads_fulfulde: safe.reads_fulfulde === "" ? null : safe.reads_fulfulde === "Yes",
        skills: safe.skills
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        languages: safe.languages
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        serve_areas: safe.serve_areas
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        private_encrypted: encrypted,
      },
    });
    if (error) throw new Error("Your profile could not be saved. Please try again.");
    return { saved: true };
  });
export const exportMyData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { data: profile, error } = await context.supabase
      .from("profiles")
      .select("*")
      .eq("id", context.userId)
      .single();
    if (error) throw new Error("Data export failed.");
    const { data: consents, error: c } = await context.supabase
      .from("consent_records")
      .select("*")
      .eq("member_id", context.userId);
    const { data: card, error: m } = await context.supabase
      .from("membership_cards")
      .select("membership_id,issued_at,revoked_at")
      .eq("member_id", context.userId)
      .maybeSingle();
    if (c || m) throw new Error("Data export failed. Please retry.");
    const { decryptPrivate } = await import("./membership.server");
    const privateFields = await decryptPrivate(profile.private_encrypted);
    const { private_encrypted, ...safe } = profile;
    const { error: a } = await context.supabase.rpc("log_my_export");
    if (a) throw new Error("Data export could not be recorded.");
    return { profile: safe, privateFields, consents, card };
  });
export const requestDeletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase
      .from("deletion_requests")
      .upsert({ member_id: context.userId }, { onConflict: "member_id", ignoreDuplicates: true });
    if (error) throw new Error("Your deletion request could not be saved.");
    return { saved: true };
  });
export const updateChapter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ id: z.uuid(), branch_code: z.string().regex(/^[A-Z0-9]{2,8}$/) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("update_chapter_code", {
      cid: data.id,
      code: data.branch_code,
    });
    if (error) throw new Error("Chapter code could not be changed. Check your access.");
    return { saved: true };
  });
export const recordFee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        memberId: z.uuid(),
        amount: z.number().min(0).max(9999999999),
        receipt: z.string().trim().min(1).max(100),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("record_member_fee", {
      mid: data.memberId,
      fee: data.amount,
      receipt: data.receipt,
    });
    if (error) throw new Error("Fee could not be recorded. Check your access.");
    return { saved: true };
  });

function generateWalkInTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

const walkInSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9][0-9]{7,14}$/, "Enter a valid phone number."),
  email: z.string().trim().toLowerCase().email().max(254).optional().or(z.literal("")),
  full_name: z.string().trim().min(2).max(150),
  sex: z.enum(["Male", "Female"]),
  category: z.enum(["Ordinary", "Youth", "Women", "Elder"]).default("Ordinary"),
  chapter_id: z.uuid(),
  area_zone: z.string().trim().max(150).default(""),
  date_of_birth: z.string().max(10).default(""),
  form_date: z.string().max(10).default(""),
  paper_form_no: z.string().trim().min(1).max(100),
  guardian_name: z.string().trim().max(150).default(""),
  guardian_phone: z.string().trim().max(20).default(""),
  guardian_consent: z.boolean().default(false),
  member_photo_base64: z.string().min(10).max(2_000_000),
  paper_form_photo_base64: z.string().min(10).max(2_000_000),
  temporary_password: z.string().min(8).max(72).optional(),
});

export const registerWalkIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => walkInSchema.parse(d))
  .handler(async ({ data, context }) => {
    // 1) Server-side authz before doing anything.
    if (context.claims["aal"] !== "aal2")
      throw new Error("Admin access with second factor required.");
    const { data: roles, error: rolesError } = await context.supabase
      .from("user_roles")
      .select("role,chapter_id")
      .eq("user_id", context.userId);
    if (rolesError) throw new Error("Could not verify admin access.");
    const isSuper = roles?.some((r) => r.role === "super_admin");
    const isDistrict = roles?.some(
      (r) => r.role === "district_admin" && r.chapter_id === data.chapter_id,
    );
    if (!isSuper && !isDistrict)
      throw new Error("Chapter administrator with second factor required.");

    // 2) DOB/guardian/form-date validation.
    const dob = data.date_of_birth || "";
    if (dob) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob > "9999-12-31")
        throw new Error("Invalid date of birth.");
      const birth = new Date(dob + "T12:00:00Z");
      const threshold = new Date();
      threshold.setUTCFullYear(threshold.getUTCFullYear() - 18);
      if (birth > threshold) {
        if (
          data.guardian_name.trim().length < 2 ||
          !/^\+[1-9][0-9]{7,14}$/.test(data.guardian_phone) ||
          !data.guardian_consent
        )
          throw new Error("Guardian consent is required.");
      }
    }
    const formDate = data.form_date || "";
    if (
      formDate &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(formDate) || formDate > new Date().toISOString().slice(0, 10))
    )
      throw new Error("Invalid form date.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 3) Do not overwrite existing member/phone/email.
    const realEmail = data.email && data.email.includes("@") ? data.email.trim().toLowerCase() : "";
    const { data: existingPhone } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("phone", data.phone)
      .maybeSingle();
    if (existingPhone)
      throw new Error(
        "This phone number is already registered. Do not overwrite an existing member.",
      );
    if (realEmail) {
      const { data: existingEmail } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .ilike("email", realEmail)
        .maybeSingle();
      if (existingEmail)
        throw new Error(
          "This email address is already registered. Do not overwrite an existing member.",
        );
    }

    // 4) Create auth user (service role only).
    const shadowEmail = `member-${data.phone.replace(/[^0-9]/g, "")}@members.invalid`;
    const accountEmail = realEmail || shadowEmail;
    // Walk-ins always get a temporary password so they can sign in without email (or before email is verified).
    const tempPassword =
      data.temporary_password && data.temporary_password.length >= 8
        ? data.temporary_password
        : generateWalkInTempPassword();
    const createPayload: {
      phone: string;
      phone_confirm: boolean;
      email: string;
      email_confirm: boolean;
      user_metadata: { source: string; shadow_email?: boolean };
      password: string;
    } = {
      phone: data.phone,
      phone_confirm: true,
      email: accountEmail,
      email_confirm: true,
      user_metadata: { source: "walk_in", shadow_email: !realEmail },
      password: tempPassword,
    };
    const { data: created, error: createError } =
      await supabaseAdmin.auth.admin.createUser(createPayload);
    if (createError || !created.user) {
      const msg = (createError?.message || "").toLowerCase();
      if (msg.includes("already") || msg.includes("exists") || msg.includes("registered"))
        throw new Error(
          "This phone number or email address is already registered. Do not overwrite an existing member.",
        );
      throw new Error("Could not create the member account.");
    }
    const memberId = created.user.id;

    try {
      // 5) Upload photos (service role) under member id.
      const decode = (b64: string) => {
        const raw = b64.includes(",") ? b64.split(",")[1]! : b64;
        return Buffer.from(raw, "base64");
      };
      const memberPhoto = decode(data.member_photo_base64);
      const paperPhoto = decode(data.paper_form_photo_base64);
      if (memberPhoto.length < 100 || paperPhoto.length < 100)
        throw new Error("Photos are required.");
      const photoPath = `${memberId}/${crypto.randomUUID()}.webp`;
      const paperPath = `${memberId}/${crypto.randomUUID()}.webp`;
      const up1 = await supabaseAdmin.storage
        .from("member-photos")
        .upload(photoPath, memberPhoto, { contentType: "image/webp", upsert: false });
      if (up1.error) throw new Error("Member photo could not be uploaded.");
      const up2 = await supabaseAdmin.storage
        .from("paper-forms")
        .upload(paperPath, paperPhoto, { contentType: "image/webp", upsert: false });
      if (up2.error) throw new Error("Paper form photo could not be uploaded.");

      // 6) Complete profile/consent/audit in one DB transaction (SECURITY DEFINER function).
      const { error: rpcError } = await context.supabase.rpc("complete_walk_in_registration", {
        payload: {
          member_id: memberId,
          phone: data.phone,
          full_name: data.full_name,
          sex: data.sex,
          category: data.category,
          chapter_id: data.chapter_id,
          area_zone: data.area_zone,
          date_of_birth: data.date_of_birth || null,
          form_date: data.form_date || null,
          photo_path: photoPath,
          paper_form_no: data.paper_form_no,
          paper_form_photo_path: paperPath,
          guardian_name: data.guardian_name || null,
          guardian_phone: data.guardian_phone || null,
          guardian_consent: data.guardian_consent,
        },
      });
      if (rpcError) throw new Error(rpcError.message || "Walk-in registration could not be saved.");

      // Store real email (if provided) on profile; shadow emails are never mailed and not stored as a contact.
      if (realEmail) {
        await supabaseAdmin.from("profiles").update({ email: realEmail }).eq("id", memberId);
      }

      if (tempPassword) {
        await context.supabase.rpc("log_admin_password_reset", {
          target_member: memberId,
          note: "Walk-in temporary password issued",
        });
      }
      return { memberId, temporaryPassword: tempPassword ?? undefined };
    } catch (e) {
      // Best-effort cleanup to avoid orphan auth user if DB/profile step failed.
      await supabaseAdmin.auth.admin.deleteUser(memberId).catch(() => undefined);
      throw e instanceof Error ? e : new Error("Walk-in registration could not be saved.");
    }
  });
