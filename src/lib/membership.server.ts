import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

function publicSupabaseConfig() {
  const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  return { url, key };
}

/** Server-only public member count for the Home SSR shell. */
export async function publicMemberCount(): Promise<number | null> {
  try {
    const { url, key } = publicSupabaseConfig();
    if (!url || !key) return null;
    const res = await fetch(`${url}/rest/v1/rpc/public_member_count`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return typeof data === "number" ? data : 0;
  } catch {
    return null;
  }
}

export function publicClient() {
  const { url, key } = publicSupabaseConfig();
  if (!url || !key) {
    throw new Error("Missing public Supabase configuration.");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}
function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
export async function hashToken(token: string) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
}
export async function cardToken(id: string) {
  const secret = process.env["CARD_SIGNING_KEY"];
  if (!secret) throw new Error("Card signing is not configured.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id)));
  return `${id}.${signature}`;
}
export async function validToken(token: string) {
  const id = token.split(".")[0];
  if (!id || !/^[-a-f0-9]{36}\.[a-f0-9]{64}$/.test(token)) return false;
  const expected = await cardToken(id);
  let diff = expected.length ^ token.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}
export async function encryptPrivate(value: unknown) {
  const secret = process.env["MEMBER_ENCRYPTION_KEY"];
  if (!secret) throw new Error("Private profile encryption is not configured.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return JSON.stringify({ v: 1, iv: Array.from(iv), data: Array.from(new Uint8Array(cipher)) });
}
export async function decryptPrivate(value: string | null) {
  if (!value) return {};
  const secret = process.env["MEMBER_ENCRYPTION_KEY"];
  if (!secret) throw new Error("Private profile encryption is not configured.");
  const parsed = JSON.parse(value) as { iv: number[]; data: number[] };
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(parsed.iv) },
    key,
    new Uint8Array(parsed.data),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as Record<string, string>;
}
