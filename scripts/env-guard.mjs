import fs from "node:fs";
import path from "node:path";

export function readDotEnv(file) {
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

export function loadEnv() {
  return {
    ...readDotEnv(path.resolve(".env")),
    ...readDotEnv(path.resolve(".env.local")),
  };
}

export function envValue(key, fileEnv = loadEnv()) {
  return process.env[key] || fileEnv[key] || "";
}

export function projectRefFromUrl(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { error: "SUPABASE_URL is not a valid URL." };
  }
  if (host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1") {
    return { local: true, host, ref: null };
  }
  const m = /^([a-z0-9-]+)\.supabase\.co$/i.exec(host);
  if (m) return { local: false, host, ref: m[1].toLowerCase() };
  // Hosted/custom domain: cannot derive ref safely.
  return { local: false, host, ref: null };
}

/**
 * Guard scripts/tests that mutate or probe a Supabase project.
 * - Local Supabase is always allowed.
 * - Hosted Supabase is allowed only when its project ref equals
 *   SUPABASE_PROJECT_REF_ALLOWED and does not equal
 *   SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED.
 */
export function assertSafeProjectTarget(opts = {}) {
  const fileEnv = opts.fileEnv ?? loadEnv();
  const url = opts.url ?? envValue("SUPABASE_URL", fileEnv);
  const allowed = (opts.allowedRef ?? envValue("SUPABASE_PROJECT_REF_ALLOWED", fileEnv))
    .trim()
    .toLowerCase();
  const blocked = (
    opts.blockedRef ?? envValue("SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED", fileEnv)
  )
    .trim()
    .toLowerCase();
  const label = opts.label ?? "This script";

  if (!url) {
    throw new Error(
      `${label} requires SUPABASE_URL. Set it in .env.local (staging) or .env (local).`,
    );
  }

  const parsed = projectRefFromUrl(url);
  if (parsed.error) throw new Error(parsed.error);
  if (parsed.local) {
    return { mode: "local", host: parsed.host, ref: null, url };
  }

  const ref = parsed.ref;
  if (!ref) {
    throw new Error(
      `${label} refuses to run against a non-local Supabase URL (${parsed.host}) because the project ref cannot be verified. Use a https://<ref>.supabase.co staging URL.`,
    );
  }
  if (blocked && ref === blocked) {
    throw new Error(
      `${label} refuses to run against the blocked production project ref (${ref}). Use the staging project.`,
    );
  }
  if (!allowed) {
    throw new Error(
      `${label} refuses to run against hosted Supabase without SUPABASE_PROJECT_REF_ALLOWED. Set the staging project ref in .env.local.`,
    );
  }
  if (ref !== allowed) {
    throw new Error(
      `${label} refuses to run against project ref "${ref}" because it does not match SUPABASE_PROJECT_REF_ALLOWED. Use the staging project.`,
    );
  }

  return { mode: "staging", host: parsed.host, ref, url };
}
