import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePhone, phonePattern } from "@/lib/registration-core";
import { failureUpdate, throttleDecision, type ThrottleRow } from "@/lib/auth-throttle-core";
import { verifyBotCheck } from "@/lib/bot-check";

const passwordSchema = z.string().min(8, "Password must be at least 8 characters.").max(72);
const emailSchema = z.string().trim().toLowerCase().email().max(254);

function getAuthMode(): "email" | "sms_otp" | "password" {
  const v = (process.env["AUTH_MODE"] || process.env["VITE_AUTH_MODE"] || "email").toLowerCase();
  if (v === "sms_otp" || v === "password" || v === "email") return v;
  return "email";
}

/**
 * Local development only: Supabase's local SMTP captures OTP emails in Mailpit
 * instead of delivering them. Never enabled in production builds or against a
 * hosted Supabase URL.
 */
function localMailboxUrl(): string {
  if (process.env["NODE_ENV"] === "production" || !import.meta.env.DEV) return "";
  const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"] || "";
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) return "";
  return process.env["MAILPIT_URL"] || "http://127.0.0.1:54324";
}

export const getPublicAuthConfig = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  return {
    mode: getAuthMode(),
    turnstileSiteKey:
      process.env["TURNSTILE_SITE_KEY"] || process.env["VITE_TURNSTILE_SITE_KEY"] || "",
    localMailboxUrl: localMailboxUrl(),
  };
});

export const getLocalDevOtpCode = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z.object({ email: z.string().max(254), since: z.string().max(40).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const mailboxUrl = localMailboxUrl();
    if (!mailboxUrl) return { code: null as string | null, mailboxUrl: "" };
    const parsed = emailSchema.safeParse(data.email);
    if (!parsed.success) return { code: null as string | null, mailboxUrl };
    const since = data.since ? Date.parse(data.since) - 2000 : 0;
    try {
      const res = await fetch(`${mailboxUrl}/api/v1/messages?limit=20`, {
        headers: { accept: "application/json" },
      });
      if (!res.ok) return { code: null as string | null, mailboxUrl };
      const list = (await res.json()) as {
        messages?: Array<{ ID?: string; Created?: string; To?: Array<{ Address?: string }> }>;
      };
      for (const msg of list.messages ?? []) {
        if (!msg.ID) continue;
        if (msg.Created && Date.parse(msg.Created) < since) continue;
        if (msg.To?.[0]?.Address?.toLowerCase() !== parsed.data) continue;
        const detail = await fetch(`${mailboxUrl}/api/v1/message/${encodeURIComponent(msg.ID)}`, {
          headers: { accept: "application/json" },
        });
        if (!detail.ok) continue;
        const body = (await detail.json()) as { Text?: string; HTML?: string };
        const match = `${body.Text ?? ""} ${body.HTML ?? ""}`.match(/\b\d{6}\b/);
        if (match) return { code: match[0] ?? null, mailboxUrl };
      }
      return { code: null as string | null, mailboxUrl };
    } catch {
      return { code: null as string | null, mailboxUrl };
    }
  });

function requestIp() {
  const req = getRequest();
  const h = req?.headers;
  return (
    h?.get("cf-connecting-ip") ||
    h?.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h?.get("x-real-ip") ||
    "unknown"
  );
}

async function readThrottle(key: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("auth_throttle")
    .select("key,window_started_at,fail_count,blocked_until")
    .eq("key", key)
    .maybeSingle();
  return data as ThrottleRow | null;
}

async function writeThrottle(row: {
  key: string;
  window_started_at: string;
  fail_count: number;
  blocked_until: string | null;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("auth_throttle").upsert(row);
}

async function throttle(key: string, limit: number, windowSeconds: number, blockSeconds: number) {
  const now = new Date();
  const row = await readThrottle(key);
  const decision = throttleDecision(row, now, limit, windowSeconds, blockSeconds);
  if (!decision.allowed) {
    if (decision.blockedUntil) {
      await writeThrottle({
        key,
        window_started_at: now.toISOString(),
        fail_count: decision.failCount,
        blocked_until: decision.blockedUntil,
      });
    }
    throw new Error("Too many attempts. Please wait and try again later.");
  }
  return decision;
}

async function recordFailure(key: string, windowSeconds: number) {
  const now = new Date();
  const row = await readThrottle(key);
  await writeThrottle({ key, ...failureUpdate(row, now, windowSeconds) });
}

async function clearFailures(key: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("auth_throttle").delete().eq("key", key);
}

function isDuplicateIdentityError(message: string) {
  const msg = (message || "").toLowerCase();
  return msg.includes("already") || msg.includes("exists") || msg.includes("registered");
}

function friendlyEmailSendError(err: unknown) {
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  if (msg.includes("rate limit") || msg.includes("too many") || msg.includes("429")) {
    return "Too many requests. Please wait a few minutes and try again.";
  }
  if (msg.includes("quota") || msg.includes("limit exceeded")) {
    return "Too many requests. Please try again later.";
  }
  return "We could not send a code right now. Check your connection and try again.";
}

export const requestEmailOtp = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        email: z.string(),
        turnstileToken: z.string().max(2048).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (getAuthMode() !== "email") throw new Error("Email sign-in is not enabled.");
    await verifyBotCheck(data.turnstileToken);
    const email = emailSchema.parse(data.email);
    const ip = requestIp();
    await throttle(`email:ip:${ip}`, 10, 3600, 3600);
    await throttle(`email:regday:${ip}`, 20, 86400, 86400);
    await throttle(`email:addr:${email}`, 5, 3600, 3600);

    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Sign-in is not available right now.");
    const anon = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await anon.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    if (error) {
      if (import.meta.env.DEV) console.warn("[requestEmailOtp]", error.message);
      throw new Error(friendlyEmailSendError(error));
    }
    return { ok: true };
  });

export const assertEmailOtpAllowed = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ email: z.string(), turnstileToken: z.string().max(2048).default("") }).parse(d),
  )
  .handler(async ({ data }) => {
    if (getAuthMode() !== "email") return { ok: true };
    await verifyBotCheck(data.turnstileToken);
    const email = emailSchema.parse(data.email);
    const ip = requestIp();
    await throttle(`emailverify:ip:${ip}`, 30, 900, 900);
    await throttle(`emailverify:addr:${email}`, 15, 900, 900);
    return { ok: true };
  });

export const reportEmailOtpFailure = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const email = emailSchema.safeParse(data.email);
    const ip = requestIp();
    await recordFailure(`emailverify:ip:${ip}`, 900);
    if (email.success) await recordFailure(`emailverify:addr:${email.data}`, 900);
    return { ok: true };
  });

export const clearEmailOtpFailures = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const email = emailSchema.safeParse(data.email);
    const ip = requestIp();
    await clearFailures(`emailverify:ip:${ip}`);
    if (email.success) await clearFailures(`emailverify:addr:${email.data}`);
    return { ok: true };
  });

function isShadowEmail(email?: string | null) {
  return Boolean(email && email.toLowerCase().endsWith("@members.invalid"));
}

async function emailAlreadyUsed(email: string, excludeUserId?: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .ilike("email", email)
    .maybeSingle();
  if (profile && profile.id !== excludeUserId) return true;
  let page = 1;
  while (true) {
    const { data } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (data.users.some((u) => u.email?.toLowerCase() === email && u.id !== excludeUserId))
      return true;
    if (data.users.length < 1000) break;
    page++;
  }
  return false;
}

async function anonAuthClient() {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Sign-in is not available right now.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Walk-in shadow accounts can add and verify a real email later (one account per email). */
export const requestProfileEmailVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ email: z.string(), turnstileToken: z.string().max(2048).default("") }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (getAuthMode() !== "email") throw new Error("Email sign-in is not enabled.");
    await verifyBotCheck(data.turnstileToken);
    const email = emailSchema.parse(data.email);
    const { data: userData } = await context.supabase.auth.getUser();
    const user = userData.user;
    if (!user || !isShadowEmail(user.email))
      throw new Error("Email verification is only available for accounts without an email.");
    if (await emailAlreadyUsed(email, context.userId))
      throw new Error("This email address is already registered. Use a different email address.");
    const ip = requestIp();
    await throttle(`email:ip:${ip}`, 10, 3600, 3600);
    await throttle(`email:addr:${email}`, 5, 3600, 3600);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(context.userId, {
      email,
      email_confirm: false,
      user_metadata: { ...(user.user_metadata ?? {}), pending_email: email },
    });
    if (upErr) throw new Error(friendlyEmailSendError(upErr));
    const anon = await anonAuthClient();
    const { error } = await anon.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (error) throw new Error(friendlyEmailSendError(error));
    return { ok: true };
  });

export const verifyProfileEmailCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        email: z.string(),
        token: z.string().regex(/^\d{6,8}$/),
        turnstileToken: z.string().max(2048).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await verifyBotCheck(data.turnstileToken);
    const email = emailSchema.parse(data.email);
    const { data: userData } = await context.supabase.auth.getUser();
    const user = userData.user;
    if (!user || user.email?.toLowerCase() !== email)
      throw new Error("Request a code for this email address first.");
    const ip = requestIp();
    await throttle(`emailverify:ip:${ip}`, 30, 900, 900);
    await throttle(`emailverify:addr:${email}`, 15, 900, 900);
    const anon = await anonAuthClient();
    const { error } = await anon.auth.verifyOtp({ email, token: data.token, type: "email" });
    if (error) {
      await recordFailure(`emailverify:ip:${ip}`, 900);
      await recordFailure(`emailverify:addr:${email}`, 900);
      throw new Error("The code or email address is not correct. Check it and try again.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(context.userId, {
      email_confirm: true,
      user_metadata: {
        ...(user.user_metadata ?? {}),
        shadow_email: false,
        pending_email: null,
      },
    });
    if (upErr) throw new Error("Could not finish email verification.");
    await supabaseAdmin.from("profiles").update({ email }).eq("id", context.userId);
    await clearFailures(`emailverify:ip:${ip}`);
    await clearFailures(`emailverify:addr:${email}`);
    return { ok: true };
  });

export const registerWithPassword = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        phone: z.string(),
        password: passwordSchema,
        turnstileToken: z.string().max(2048).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (getAuthMode() !== "password") throw new Error("Password sign-up is not enabled.");
    await verifyBotCheck(data.turnstileToken);
    const phone = normalizePhone(data.phone);
    if (!phonePattern.test(phone))
      throw new Error("Enter a valid phone number with its country code.");
    const ip = requestIp();
    await throttle(`reg:ip:${ip}`, 10, 3600, 3600);
    await throttle(`reg:phone:${phone}`, 5, 3600, 3600);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (existing) {
      throw new Error(
        "We could not complete registration. If you already have an account, sign in instead.",
      );
    }
    const { error } = await supabaseAdmin.auth.admin.createUser({
      phone,
      password: data.password,
      phone_confirm: true,
      user_metadata: { source: "self_register_password" },
    });
    if (error) {
      if (import.meta.env.DEV) console.warn("[registerWithPassword]", error.message);
      if (isDuplicateIdentityError(error.message)) {
        throw new Error(
          "We could not complete registration. If you already have an account, sign in instead.",
        );
      }
      throw new Error("We could not complete registration. Please try again.");
    }
    await clearFailures(`reg:phone:${phone}`);
    return { ok: true, phone };
  });

export const assertSmsOtpAllowed = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ phone: z.string(), turnstileToken: z.string().max(2048).default("") }).parse(d),
  )
  .handler(async ({ data }) => {
    await verifyBotCheck(data.turnstileToken);
    const phone = normalizePhone(data.phone);
    const ip = requestIp();
    await throttle(`smsverify:ip:${ip}`, 30, 900, 900);
    if (phonePattern.test(phone)) await throttle(`smsverify:phone:${phone}`, 15, 900, 900);
    return { ok: true };
  });

export const reportSmsOtpFailure = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ phone: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const phone = normalizePhone(data.phone);
    const ip = requestIp();
    await recordFailure(`smsverify:ip:${ip}`, 900);
    if (phonePattern.test(phone)) await recordFailure(`smsverify:phone:${phone}`, 900);
    return { ok: true };
  });

export const clearSmsOtpFailures = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ phone: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const phone = normalizePhone(data.phone);
    const ip = requestIp();
    await clearFailures(`smsverify:ip:${ip}`);
    if (phonePattern.test(phone)) await clearFailures(`smsverify:phone:${phone}`);
    return { ok: true };
  });

export const reportPasswordLoginFailure = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ phone: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const phone = normalizePhone(data.phone);
    const ip = requestIp();
    await recordFailure(`login:ip:${ip}`, 900);
    if (phonePattern.test(phone)) await recordFailure(`login:phone:${phone}`, 900);
    return { ok: true };
  });

export const clearPasswordLoginFailures = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ phone: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const phone = normalizePhone(data.phone);
    const ip = requestIp();
    await clearFailures(`login:ip:${ip}`);
    if (phonePattern.test(phone)) await clearFailures(`login:phone:${phone}`);
    return { ok: true };
  });

export const assertLoginAllowed = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ phone: z.string(), turnstileToken: z.string().max(2048).default("") }).parse(d),
  )
  .handler(async ({ data }) => {
    await verifyBotCheck(data.turnstileToken);
    const phone = normalizePhone(data.phone);
    const ip = requestIp();
    await throttle(`login:ip:${ip}`, 20, 900, 900);
    if (phonePattern.test(phone)) await throttle(`login:phone:${phone}`, 10, 900, 900);
    return { ok: true };
  });

export const markContactChecked = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ memberId: z.uuid(), note: z.string().trim().min(3).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("mark_contact_checked", {
      mid: data.memberId,
      note: data.note,
    });
    if (error) throw new Error(error.message || "Could not save contact check.");
    return { ok: true };
  });

export const resetMemberPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ memberId: z.uuid(), reason: z.string().trim().min(3).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (context.claims["aal"] !== "aal2")
      throw new Error("Admin access with second factor required.");
    const { data: roles, error: rolesError } = await context.supabase
      .from("user_roles")
      .select("role,chapter_id")
      .eq("user_id", context.userId);
    if (rolesError) throw new Error("Could not verify admin access.");
    const isSuper = roles?.some((r) => r.role === "super_admin");
    const { data: target, error: tErr } = await context.supabase
      .from("profiles")
      .select("id,chapter_id")
      .eq("id", data.memberId)
      .single();
    if (tErr || !target) throw new Error("Member not found.");
    const isDistrict = roles?.some(
      (r) => r.role === "district_admin" && r.chapter_id === target.chapter_id,
    );
    if (!isSuper && !isDistrict)
      throw new Error("Chapter administrator with second factor required.");
    const tempPassword = generateTempPassword();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(data.memberId, {
      password: tempPassword,
    });
    if (upErr) throw new Error("Password could not be reset.");
    const { error: rpcErr } = await context.supabase.rpc("log_admin_password_reset", {
      target_member: data.memberId,
      note: data.reason,
    });
    if (rpcErr) {
      if (import.meta.env.DEV) console.warn("[resetMemberPassword] audit", rpcErr.message);
    }
    return { tempPassword };
  });

function generateTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export const getPasswordChangeRequired = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    // Password-change gate applies to password-based sign-in modes only.
    if (getAuthMode() === "sms_otp") return { required: false };
    const { data, error } = await context.supabase
      .from("profiles")
      .select("password_change_required")
      .eq("id", context.userId)
      .single();
    if (error) throw new Error("Your profile could not be loaded.");
    return { required: Boolean(data?.password_change_required) };
  });

export const clearPasswordChangeRequired = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.rpc("clear_password_change_required");
    if (error) throw new Error("Could not update password status.");
    return { ok: true };
  });
