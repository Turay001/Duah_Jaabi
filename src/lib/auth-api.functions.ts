import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePhone, phonePattern } from "@/lib/registration-core";

const passwordSchema = z.string().min(8, "Password must be at least 8 characters.").max(72);

function getAuthMode(): "password" | "sms_otp" {
  const v = (process.env["AUTH_MODE"] || process.env["VITE_AUTH_MODE"] || "password").toLowerCase();
  return v === "sms_otp" ? "sms_otp" : "password";
}

export const getPublicAuthConfig = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  return {
    mode: getAuthMode(),
    turnstileSiteKey:
      process.env["TURNSTILE_SITE_KEY"] || process.env["VITE_TURNSTILE_SITE_KEY"] || "",
  };
});

async function verifyTurnstile(token: string) {
  const secret = process.env["TURNSTILE_SECRET_KEY"];
  if (!secret) return; // not configured (local dev) — skip
  if (!token) throw new Error("Security check failed. Please try again.");
  const body = new URLSearchParams({ secret, response: token });
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
  const out = (await res.json().catch(() => null)) as { success?: boolean } | null;
  if (!out?.success) throw new Error("Security check failed. Please try again.");
}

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

async function throttle(key: string, limit: number, windowSeconds: number, blockSeconds: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const { data } = await supabaseAdmin
    .from("auth_throttle")
    .select("key,window_started_at,fail_count,blocked_until")
    .eq("key", key)
    .maybeSingle();
  const row = data as { key: string; window_started_at: string; fail_count: number; blocked_until: string | null } | null;
  if (row?.blocked_until && new Date(row.blocked_until) > now) {
    throw new Error("Too many attempts. Please wait and try again later.");
  }
  const windowStart = row?.window_started_at ? new Date(row.window_started_at) : null;
  const inWindow = windowStart && now.getTime() - windowStart.getTime() < windowSeconds * 1000;
  const count = inWindow && row ? Number(row.fail_count || 0) : 0;
  if (count >= limit) {
    const blockedUntil = new Date(now.getTime() + blockSeconds * 1000).toISOString();
    await supabaseAdmin
      .from("auth_throttle")
      .upsert({
        key,
        window_started_at: now.toISOString(),
        fail_count: count,
        blocked_until: blockedUntil,
      });
    throw new Error("Too many attempts. Please wait and try again later.");
  }
  return { count, inWindow };
}

async function recordFailure(key: string, windowSeconds: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const { data } = await supabaseAdmin
    .from("auth_throttle")
    .select("key,window_started_at,fail_count")
    .eq("key", key)
    .maybeSingle();
  const row = data as { key: string; window_started_at: string; fail_count: number; blocked_until: string | null } | null;
  const windowStart = row?.window_started_at ? new Date(row.window_started_at) : null;
  const inWindow = windowStart && now.getTime() - windowStart.getTime() < windowSeconds * 1000;
  const fail_count = inWindow && row ? Number(row.fail_count || 0) + 1 : 1;
  await supabaseAdmin
    .from("auth_throttle")
    .upsert({
      key,
      window_started_at: inWindow && row ? row.window_started_at : now.toISOString(),
      fail_count,
      blocked_until: null,
    });
}

async function clearFailures(key: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin
    .from("auth_throttle")
    .delete()
    .eq("key", key);
}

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
    await verifyTurnstile(data.turnstileToken);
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
      // Generic message (do not reveal existence)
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
      const msg = (error.message || "").toLowerCase();
      if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
        throw new Error(
          "We could not complete registration. If you already have an account, sign in instead.",
        );
      }
      throw new Error("We could not complete registration. Please try again.");
    }
    await clearFailures(`reg:phone:${phone}`);
    return { ok: true, phone };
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
    if (getAuthMode() !== "password") return { ok: true };
    await verifyTurnstile(data.turnstileToken);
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
    const { error } = await context.supabase.rpc(
      "mark_contact_checked" as any,
      { mid: data.memberId, note: data.note } as any,
    );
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
    const { error: rpcErr } = await context.supabase.rpc(
      "log_admin_password_reset" as any,
      { target_member: data.memberId, note: data.reason } as any,
    );
    if (rpcErr) {
      // password was reset but audit/flag failed - still return temp password but warn
      if (import.meta.env.DEV) console.warn("[resetMemberPassword] audit", rpcErr.message);
    }
    return { tempPassword };
  });

function generateTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export const clearPasswordChangeRequired = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.rpc("clear_password_change_required");
    if (error) throw new Error("Could not update password status.");
    return { ok: true };
  });
