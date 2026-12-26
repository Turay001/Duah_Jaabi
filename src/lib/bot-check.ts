/**
 * Server-only Cloudflare Turnstile configuration and fail-closed checks.
 *
 * Production (NODE_ENV=production) or REQUIRE_BOT_CHECK=1 requires a real
 * TURNSTILE_SECRET_KEY. Local development/tests can explicitly opt out with
 * TURNSTILE_DISABLED=1; that opt-out is refused when bot checks are required.
 */

export const BOT_CHECK_REQUIRED_MESSAGE =
  "Bot protection is not configured. Set TURNSTILE_SECRET_KEY (and VITE_TURNSTILE_SITE_KEY) before production use.";
export const BOT_CHECK_DISABLED_IN_PRODUCTION_MESSAGE =
  "Bot protection cannot be disabled in production or when REQUIRE_BOT_CHECK=1.";
export const BOT_CHECK_LOCAL_UNCONFIGURED_MESSAGE =
  "Bot protection is not configured. Set TURNSTILE_SECRET_KEY or set TURNSTILE_DISABLED=1 for local development only.";
export const BOT_CHECK_FAILED_MESSAGE = "Security check failed. Please try again.";

export type EnvLike = Record<string, string | undefined>;

export function botCheckConfig(env: EnvLike = process.env as EnvLike) {
  const secret = (env["TURNSTILE_SECRET_KEY"] ?? "").trim();
  const disabled = env["TURNSTILE_DISABLED"] === "1";
  const required = env["REQUIRE_BOT_CHECK"] === "1" || env["NODE_ENV"] === "production";
  return {
    secret,
    disabled,
    required,
    configured: secret.length > 0,
  };
}

/** Fails closed whenever bot protection is required but not configured. */
export function assertBotCheckConfig(env: EnvLike = process.env as EnvLike) {
  const cfg = botCheckConfig(env);
  if (cfg.required && !cfg.configured) throw new Error(BOT_CHECK_REQUIRED_MESSAGE);
  if (cfg.required && cfg.disabled) throw new Error(BOT_CHECK_DISABLED_IN_PRODUCTION_MESSAGE);
  return cfg;
}

/** Startup health check: refuses to serve production without bot protection. */
export function assertStartupHealth(env: EnvLike = process.env as EnvLike) {
  return assertBotCheckConfig(env);
}

/**
 * Verify a Turnstile token. Explicitly disabled local/test environments skip
 * verification; everything else requires a configured secret and a valid token.
 */
export async function verifyBotCheck(
  token: string,
  env: EnvLike = process.env as EnvLike,
  fetchImpl: typeof fetch = fetch,
) {
  const cfg = assertBotCheckConfig(env);
  if (!cfg.required && cfg.disabled) return;
  if (!cfg.configured) throw new Error(BOT_CHECK_LOCAL_UNCONFIGURED_MESSAGE);
  if (!token) throw new Error(BOT_CHECK_FAILED_MESSAGE);
  const body = new URLSearchParams({ secret: cfg.secret, response: token });
  const res = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
  const out = (await res.json().catch(() => null)) as { success?: boolean } | null;
  if (!out?.success) throw new Error(BOT_CHECK_FAILED_MESSAGE);
}
