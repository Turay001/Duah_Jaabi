/**
 * Local Supabase-compatible harness for offline development, Playwright smoke tests and
 * performance measurements. It implements the subset of Auth, PostgREST, Storage and RPCs
 * used by Duah Jaabi, mirroring the RLS policies and RPC contracts in drizzle/migrations.
 *
 * It is NOT a production backend: run it only with local dev keys in a disposable .env.
 * To simulate Lovable schema changes being applied, set MOCK_LOVABLE_APPLIED=1.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

const PORT = Number(process.env["MOCK_SUPABASE_PORT"] ?? "54321");
const SECRET = "local-mock-supabase-jwt-signing-key";
const DEV_OTP = "123456";
const APPLIED = process.env["MOCK_LOVABLE_APPLIED"] === "1";
const STATE_FILE = process.env["MOCK_SUPABASE_STATE"] ?? "";
const STATE_DIR = STATE_FILE ? dirname(resolve(STATE_FILE)) : "";

type Row = Record<string, any>;
type User = {
  id: string;
  phone: string;
  created_at: string;
  factors: Array<{ id: string; friendly_name: string; factor_type: string; status: string; created_at: string }>;
};

type State = {
  users: User[];
  otps: Record<string, { code: string; expires: number }>;
  factors: Record<string, Record<string, { secret: string; status: string }>>;
  challenges: Record<string, { userId: string; factorId: string; expires: number }>;
  chapters: Row[];
  profiles: Row[];
  user_roles: Row[];
  consent_records: Row[];
  card_sequences: Row[];
  membership_cards: Row[];
  audit_logs: Row[];
  fee_records: Row[];
  deletion_requests: Row[];
  storage: Record<string, { body: Uint8Array; contentType: string; owner: string }>;
};

const CHAPTERS = [
  ["Bombali", "Northern Province", "BOM"],
  ["Falaba", "Northern Province", "FAL"],
  ["Koinadugu", "Northern Province", "KOI"],
  ["Tonkolili", "Northern Province", "TON"],
  ["Kambia", "North West Province", "KAM"],
  ["Karene", "North West Province", "KAR"],
  ["Port Loko", "North West Province", "POL"],
  ["Bo", "Southern Province", "BO"],
  ["Bonthe", "Southern Province", "BON"],
  ["Moyamba", "Southern Province", "MOY"],
  ["Pujehun", "Southern Province", "PUJ"],
  ["Kailahun", "Eastern Province", "KAI"],
  ["Kenema", "Eastern Province", "KEN"],
  ["Kono", "Eastern Province", "KON"],
  ["Western Area Rural", "Western Area", "WAR"],
  ["Western Area Urban", "Western Area", "WAU"],
] as const;

function freshState(): State {
  return {
    users: [],
    otps: {},
    factors: {},
    challenges: {},
    chapters: CHAPTERS.map(([name, region, branch_code]) => ({
      id: crypto.randomUUID(),
      name,
      region,
      branch_code,
    })),
    profiles: [],
    user_roles: [],
    consent_records: [],
    card_sequences: [],
    membership_cards: [],
    audit_logs: [],
    fee_records: [],
    deletion_requests: [],
    storage: {},
  };
}

let state: State = (() => {
  if (STATE_FILE && existsSync(STATE_FILE)) {
    const parsed = JSON.parse(readFileSync(STATE_FILE, "utf8")) as State;
    for (const [k, v] of Object.entries(parsed.storage)) {
      (v as any).body = new Uint8Array((v as any).body);
    }
    return parsed;
  }
  return freshState();
})();

let persistTimer: ReturnType<typeof setTimeout> | undefined;
function persist() {
  if (!STATE_FILE) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    mkdirSync(STATE_DIR, { recursive: true });
    const serializable = { ...state, storage: Object.fromEntries(Object.entries(state.storage).map(([k, v]) => [k, { ...v, body: Array.from(v.body) }])) };
    writeFileSync(STATE_FILE, JSON.stringify(serializable));
  }, 100);
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}
function unb64(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s, "base64url"));
}
async function hmac(data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
async function signJwt(claims: Row): Promise<string> {
  const header = b64(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64(enc.encode(JSON.stringify(claims)));
  const sig = await hmac(`${header}.${payload}`);
  return `${header}.${payload}.${b64(sig)}`;
}
async function verifyJwt(token: string): Promise<Row | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const expected = await hmac(`${parts[0]}.${parts[1]}`);
  const actual = unb64(parts[2]);
  if (expected.length !== actual.length || expected.some((b, i) => b !== actual[i])) return null;
  try {
    const payload = JSON.parse(dec.decode(unb64(parts[1]))) as Row;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*", ...headers },
  });
}
function errorResponse(message: string, status = 400, code?: string) {
  return json({ message, error: message, code: code ?? "mock_error", statusCode: status }, status);
}
async function claimsOf(req: Request): Promise<Row | null> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  return verifyJwt(auth.slice(7));
}
function isService(req: Request): boolean {
  const apikey = req.headers.get("apikey") ?? "";
  return apikey.includes("secret") || (req.headers.get("authorization") ?? "").includes("service_role");
}
function hasRole(userId: string, role: string, chapterId?: string): boolean {
  return state.user_roles.some(
    (r) => r.user_id === userId && r.role === role && (chapterId === undefined || r.chapter_id === chapterId),
  );
}
function canAdmin(claims: Row | null, chapterId: string | null | undefined): boolean {
  if (!claims?.sub) return false;
  if (claims.aal !== "aal2") return false;
  if (hasRole(claims.sub, "super_admin")) return true;
  return !!chapterId && hasRole(claims.sub, "district_admin", chapterId);
}
function adminChapterIds(claims: Row | null): string[] | null {
  if (!claims?.sub || claims.aal !== "aal2") return [];
  if (hasRole(claims.sub, "super_admin")) return null; // all chapters
  return state.user_roles.filter((r) => r.user_id === claims.sub && r.role === "district_admin").map((r) => r.chapter_id).filter(Boolean);
}
function audit(actorId: string | null, chapterId: string | null | undefined, action: string, recordId: string | null) {
  state.audit_logs.push({ id: crypto.randomUUID(), actor_id: actorId, chapter_id: chapterId ?? null, action, record_id: recordId ?? null, created_at: new Date().toISOString() });
}
function now() {
  return new Date().toISOString();
}
function userPublic(u: User) {
  return {
    id: u.id,
    aud: "authenticated",
    role: "authenticated",
    email: "",
    phone: u.phone,
    phone_confirmed_at: now(),
    confirmed_at: now(),
    created_at: u.created_at,
    updated_at: u.created_at,
    app_metadata: { provider: "phone", providers: ["phone"] },
    user_metadata: {},
    identities: [],
    factors: u.factors,
  };
}
async function issueSession(user: User, aal = "aal1") {
  const iat = Math.floor(Date.now() / 1000);
  const claims = { aud: "authenticated", role: "authenticated", sub: user.id, phone: user.phone, aal, iat, exp: iat + 3600, iss: "http://127.0.0.1:54321/auth/v1" };
  const access_token = await signJwt(claims);
  const refresh_token = b64(enc.encode(`${user.id}:${aal}:${crypto.randomUUID()}`));
  return { access_token, token_type: "bearer", expires_in: 3600, expires_at: iat + 3600, refresh_token, user: userPublic(user) };
}
function findUser(id: string) {
  return state.users.find((u) => u.id === id);
}
function createUser(phone: string): User {
  const existing = state.users.find((u) => u.phone === phone);
  if (existing) return existing;
  const id = crypto.randomUUID();
  const user: User = { id, phone, created_at: now(), factors: [] };
  state.users.push(user);
  state.profiles.push({
    id,
    full_name: "",
    phone,
    sex: null,
    category: "Ordinary",
    chapter_id: null,
    area_zone: "",
    date_of_birth: null,
    photo_path: null,
    status: "DRAFT",
    rejection_reason: null,
    other_names: null,
    occupation: null,
    education_level: null,
    skills: [],
    languages: [],
    heard_via: null,
    directory_opt_in: false,
    contact_visible: false,
    private_encrypted: null,
    paper_form_no: null,
    paper_photo_path: null,
    guardian_name: null,
    guardian_phone: null,
    guardian_consent: false,
    last_card_opened_at: null,
    registered_by: null,
    last_seen_at: null,
    created_at: now(),
    updated_at: now(),
  });
  state.user_roles.push({ id: crypto.randomUUID(), user_id: id, role: "member", chapter_id: null });
  persist();
  return user;
}

// ---- Auth -----------------------------------------------------------------
async function handleAuth(req: Request, url: URL): Promise<Response> {
  const path = url.pathname;
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  if (req.method === "POST" && path === "/auth/v1/otp") {
    const phone = String(body.phone ?? "");
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return errorResponse("Invalid phone number", 400, "validation_failed");
    if (body.should_create_user === false && !state.users.some((u) => u.phone === phone)) {
      return errorResponse("User not found", 400, "user_not_found");
    }
    createUser(phone);
    state.otps[phone] = { code: DEV_OTP, expires: Date.now() + 10 * 60 * 1000 };
    persist();
    return json({}, 200);
  }
  if (req.method === "POST" && path === "/auth/v1/verify") {
    const phone = String(body.phone ?? "");
    const otp = state.otps[phone];
    if (!otp || otp.code !== String(body.token ?? "") || otp.expires < Date.now()) {
      return errorResponse("Invalid verification code", 400, "otp_expired");
    }
    delete state.otps[phone];
    const user = createUser(phone);
    return json(await issueSession(user), 200);
  }
  if (req.method === "POST" && path === "/auth/v1/token") {
    const rt = String(body.refresh_token ?? "");
    const parts = dec.decode(unb64(rt)).split(":");
    const user = findUser(parts[0] ?? "");
    if (!user) return errorResponse("Invalid refresh token", 400, "refresh_token_not_found");
    return json(await issueSession(user, parts[1] ?? "aal1"), 200);
  }
  if (req.method === "POST" && path === "/auth/v1/logout") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
  const claims = await claimsOf(req);
  if (!claims?.sub) return errorResponse("Invalid token", 401, "invalid_token");
  const user = findUser(claims.sub);
  if (!user) return errorResponse("User not found", 401, "invalid_token");
  if (req.method === "GET" && path === "/auth/v1/user") return json(userPublic(user));
  if (req.method === "GET" && path === "/auth/v1/factors") return json({ all: user.factors, totp: user.factors.filter((f) => f.factor_type === "totp") });
  if (req.method === "POST" && path === "/auth/v1/factors") {
    const id = crypto.randomUUID();
    const secret = "JBSWY3DPEHPK3PXP";
    state.factors[user.id] ??= {};
    state.factors[user.id][id] = { secret, status: "unverified" };
    const factor = { id, friendly_name: "Duah Jaabi", factor_type: "totp", status: "unverified", created_at: now() };
    user.factors.push(factor);
    persist();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#fff"/><text x="12" y="95" font-size="14">Mock authenticator QR</text></svg>';
    return json({ ...factor, type: "totp", totp: { secret, qr_code: svg } });
  }
  const factorMatch = path.match(/^\/auth\/v1\/factors\/([^/]+)(\/(challenge|verify))?$/);
  if (factorMatch) {
    const factorId = factorMatch[1]!;
    const action = factorMatch[3];
    const factor = state.factors[user.id]?.[factorId];
    if (!factor) return errorResponse("Factor not found", 404);
    const rec = user.factors.find((f) => f.id === factorId);
    if (action === "challenge" && req.method === "POST") {
      const id = crypto.randomUUID();
      state.challenges[id] = { userId: user.id, factorId, expires: Date.now() + 300000 };
      return json({ id, type: "totp", expires_at: new Date(Date.now() + 300000).toISOString() });
    }
    if (action === "verify" && req.method === "POST") {
      const ch = state.challenges[String(body.challenge_id ?? "")];
      if (!ch || ch.userId !== user.id || ch.factorId !== factorId || ch.expires < Date.now()) return errorResponse("Invalid challenge", 400);
      if (!/^\d{6}$/.test(String(body.code ?? ""))) return errorResponse("Invalid TOTP code", 400, "invalid_totp");
      delete state.challenges[String(body.challenge_id)];
      factor.status = "verified";
      if (rec) rec.status = "verified";
      persist();
      return json(await issueSession(user, "aal2"));
    }
    if (req.method === "DELETE") {
      delete state.factors[user.id]?.[factorId];
      user.factors = user.factors.filter((f) => f.id !== factorId);
      persist();
      return json({});
    }
  }
  return errorResponse(`Auth endpoint not implemented: ${path}`, 404);
}

// ---- PostgREST ------------------------------------------------------------
const TABLES: Record<string, Row[]> = {
  chapters: state.chapters,
  profiles: state.profiles,
  user_roles: state.user_roles,
  consent_records: state.consent_records,
  card_sequences: state.card_sequences,
  membership_cards: state.membership_cards,
  audit_logs: state.audit_logs,
  fee_records: state.fee_records,
  deletion_requests: state.deletion_requests,
};

function visible(table: string, row: Row, claims: Row | null): boolean {
  if (isServiceLikeCurrent(claims)) return true;
  const uid = claims?.sub;
  if (!uid) return table === "chapters";
  switch (table) {
    case "chapters":
      return true;
    case "profiles":
      return row.id === uid || canAdmin(claims, row.chapter_id);
    case "user_roles":
      return row.user_id === uid;
    case "membership_cards": {
      const p = state.profiles.find((x) => x.id === row.member_id);
      return row.member_id === uid || (!!p && canAdmin(claims, p.chapter_id));
    }
    case "consent_records": {
      const p = state.profiles.find((x) => x.id === row.member_id);
      return row.member_id === uid || (!!p && canAdmin(claims, p.chapter_id));
    }
    case "audit_logs":
      return canAdmin(claims, row.chapter_id);
    case "fee_records": {
      const p = state.profiles.find((x) => x.id === row.member_id);
      return !!p && canAdmin(claims, p.chapter_id);
    }
    case "deletion_requests":
      return row.member_id === uid;
    default:
      return false;
  }
}
// The generated client passes the publishable key, not a service key, so RLS always applies.
function isServiceLikeCurrent(_claims: Row | null) {
  return false;
}

function applyRowSelect(table: string, row: Row, select: string): Row {
  if (select.includes("*")) return { ...row };
  const fields = select.split(",").map((s) => s.trim());
  const out: Row = {};
  for (const f of fields) {
    if (!f || f.includes("(")) continue;
    if (f in row) out[f] = row[f];
  }
  return out;
}
function embed(table: string, row: Row, select: string): Row {
  const out = applyRowSelect(table, row, select);
  const embeds = [...select.matchAll(/([a-z_]+)\(([^)]*)\)/g)];
  for (const [, rel, sub] of embeds) {
    if (rel === "chapters") out[rel] = row.chapter_id ? state.chapters.find((c) => c.id === row.chapter_id) ?? null : null;
    else if (rel === "membership_cards") out[rel] = state.membership_cards.find((c) => c.member_id === row.id) ?? null;
    else out[rel] = null;
    if (Array.isArray(out[rel])) out[rel] = out[rel].map((r: Row) => applyRowSelect(rel, r, sub));
    else if (out[rel] && sub !== "*") out[rel] = applyRowSelect(rel, out[rel], sub);
  }
  return out;
}

async function handleRest(req: Request, url: URL): Promise<Response> {
  const claims = await claimsOf(req);
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "rest" && parts[1] === "v1" && parts[2] === "rpc") {
    return handleRpc(req, parts[3]!, claims);
  }
  if (parts[0] !== "rest" || parts[1] !== "v1") return errorResponse("Not found", 404);
  const table = parts[2]!;
  const rows = TABLES[table];
  if (!rows) return errorResponse(`Table not found: ${table}`, 404);
  const select = url.searchParams.get("select") ?? "*";

  if (req.method === "GET") {
    let result = rows.filter((r) => visible(table, r, claims));
    for (const [key, val] of url.searchParams) {
      if (key === "select" || key === "order" || key === "limit" || key === "offset") continue;
      const m = val.match(/^(eq|neq|gt|gte|lt|lte|in)\.(.*)$/);
      if (!m) continue;
      const [, op, target] = m;
      result = result.filter((r) => {
        const v = r[key];
        if (op === "eq") return String(v) === target;
        if (op === "neq") return String(v) !== target;
        if (op === "gt") return v != null && v > target;
        if (op === "gte") return v != null && v >= target;
        if (op === "lt") return v != null && v < target;
        if (op === "lte") return v != null && v <= target;
        if (op === "in") return target!.replace(/[()]/g, "").split(",").includes(String(v));
        return true;
      });
    }
    for (const ord of url.searchParams.getAll("order")) {
      const [field, dir] = ord.split(".");
      result = result.sort((a, b) => {
        const av = a[field!], bv = b[field!];
        const cmp = av == null ? -1 : bv == null ? 1 : String(av).localeCompare(String(bv));
        return dir === "desc" ? -cmp : cmp;
      });
    }
    const range = req.headers.get("range");
    let start = Number(url.searchParams.get("offset") ?? 0);
    let end = url.searchParams.get("limit") ? start + Number(url.searchParams.get("limit")) - 1 : Infinity;
    if (range) {
      const m = range.match(/(\d+)-(\d+)/);
      if (m) { start = Number(m[1]); end = Number(m[2]); }
    }
    result = result.slice(start, end === Infinity ? undefined : end + 1);
    const isSingle = req.headers.get("accept")?.includes("application/vnd.pgrst.object+json");
    if (isSingle) {
      if (!result[0]) return errorResponse("JSON object requested, multiple (or no) rows returned", 406, "PGRST116");
      return json(embed(table, result[0], select));
    }
    return json(result.map((r) => embed(table, r, select)), 200, { "Content-Range": `${start}-${start + result.length - 1}/${rows.length}` });
  }

  if (req.method === "POST") {
    const input = await req.json();
    const list = Array.isArray(input) ? input : [input];
    const inserted: Row[] = [];
    for (const item of list) {
      if (table === "deletion_requests") {
        const uid = claims?.sub;
        if (!uid || item.member_id !== uid) return errorResponse("Not allowed", 403);
        const existing = state.deletion_requests.find((d) => d.member_id === uid);
        if (existing) continue;
        const row = { id: crypto.randomUUID(), member_id: uid, created_at: now() };
        state.deletion_requests.push(row);
        inserted.push(row);
      } else return errorResponse("Insert not allowed on this table", 403);
    }
    persist();
    return json(inserted, 201);
  }
  return errorResponse("Method not allowed", 405);
}

// ---- RPCs -----------------------------------------------------------------
async function handleRpc(req: Request, name: string, claims: Row | null): Promise<Response> {
  const body = await req.json().catch(() => ({}));
  const uid = claims?.sub;

  if (name === "public_member_count") {
    return json(state.membership_cards.filter((c) => !c.revoked_at && state.profiles.find((p) => p.id === c.member_id)?.status === "APPROVED").length);
  }
  if (name === "verify_membership") {
    const card = state.membership_cards.find((c) => c.token_hash === body.hash);
    if (!card) return json([]);
    const p = state.profiles.find((x) => x.id === card.member_id);
    if (!p) return json([]);
    const ch = state.chapters.find((x) => x.id === p.chapter_id);
    return json([{ full_name: p.full_name, photo_path: p.photo_path, chapter: ch?.name ?? "", category: p.category, status: card.revoked_at ? "REVOKED" : "ACTIVE" }]);
  }
  if (name === "save_registration" || name === "register_walk_in") {
    const walkIn = name === "register_walk_in";
    const caller = walkIn ? null : claims;
    if (!uid && !walkIn) return errorResponse("Sign in required", 401);
    const payload = body.payload ?? {};
    const targetId = walkIn ? String(body.member_id ?? "") : uid!;
    if (walkIn) {
      if (!canAdmin(claims, state.profiles.find((p) => p.id === targetId)?.chapter_id)) return errorResponse("Not allowed", 403);
      if (!APPLIED) return errorResponse("RPC register_walk_in does not exist", 404);
    }
    const p = state.profiles.find((x) => x.id === targetId);
    if (!p) return errorResponse("Member not found", 404);
    if (!walkIn && !["DRAFT", "REJECTED"].includes(p.status)) return errorResponse("Registration already submitted");
    const submit = walkIn ? true : !!body.submit;
    if (String(payload.full_name ?? "").length > 150 || String(payload.area_zone ?? "").length > 150) return errorResponse("Details too long");
    const dob = payload.date_of_birth ? String(payload.date_of_birth) : null;
    if (dob && (dob > new Date().toISOString().slice(0, 10) || dob < "1900-01-01")) return errorResponse("Invalid date of birth");
    if (submit) {
      if (!String(payload.full_name ?? "").trim() || !["Male", "Female"].includes(payload.sex) || !payload.chapter_id || !String(payload.area_zone ?? "").trim() || (!walkIn && !APPLIED && !payload.photo_path)) {
        return errorResponse("Complete required details");
      }
      if (!walkIn) {
        if (payload.terms !== true || payload.privacy !== true || String(payload.typed_name ?? "").trim().toLowerCase() !== String(payload.full_name ?? "").trim().toLowerCase()) {
          return errorResponse("Consent and matching signature are required");
        }
        const isMinor = dob && new Date(`${dob}T12:00:00Z`) > new Date(Date.now() - 18 * 365.25 * 86400000);
        if (isMinor && (!payload.guardian_consent || String(payload.guardian_name ?? "").trim().length < 2)) return errorResponse("Guardian consent is required");
      }
    }
    if (payload.photo_path && !state.storage[payload.photo_path]) return errorResponse("Invalid photo");
    const oldStatus = p.status;
    Object.assign(p, {
      full_name: String(payload.full_name ?? "").trim(),
      sex: payload.sex || null,
      category: payload.category || "Ordinary",
      chapter_id: payload.chapter_id || null,
      area_zone: String(payload.area_zone ?? "").trim(),
      date_of_birth: dob,
      photo_path: payload.photo_path || null,
      status: submit ? "PENDING" : "DRAFT",
      rejection_reason: null,
      paper_form_no: payload.paper_form_no ?? p.paper_form_no ?? null,
      paper_photo_path: payload.paper_photo_path ?? p.paper_photo_path ?? null,
      registered_by: walkIn ? uid : p.registered_by,
      updated_at: now(),
    });
    if (submit && !walkIn) {
      state.consent_records.push({
        id: crypto.randomUUID(), member_id: targetId, version: "2026-12-v1", typed_name: payload.typed_name,
        accepted_terms: true, accepted_privacy: true,
        declaration: "I declare that the information above is true and correct.",
        guardian_name: payload.guardian_name || null, guardian_phone: payload.guardian_phone || null,
        guardian_consent: !!payload.guardian_consent, created_at: now(),
      });
    }
    if (oldStatus !== p.status) audit(walkIn ? uid : targetId, p.chapter_id, "profiles:UPDATE", p.id);
    persist();
    return json(targetId);
  }
  if (name === "approve_member") {
    const p = state.profiles.find((x) => x.id === body.mid);
    if (!p || !canAdmin(claims, p.chapter_id)) return errorResponse("Chapter administrator with second factor required", 403);
    if (p.status !== "PENDING") return errorResponse("Member is not pending");
    if (!/^[a-f0-9]{64}$/.test(String(body.hash ?? ""))) return errorResponse("Invalid card token");
    if (state.membership_cards.some((c) => c.member_id === p.id)) return errorResponse("Member already has a card");
    const ch = state.chapters.find((c) => c.id === p.chapter_id)!;
    const y = new Date().getFullYear();
    let seq = state.card_sequences.find((s) => s.chapter_id === ch.id && s.year === y);
    if (!seq) { seq = { chapter_id: ch.id, year: y, next_number: 0 }; state.card_sequences.push(seq); }
    seq.next_number += 1;
    const membershipId = `DJ-${ch.branch_code}-${String(y).slice(-2)}-${String(seq.next_number).padStart(4, "0")}`;
    state.membership_cards.push({ id: body.cid, member_id: p.id, membership_id: membershipId, token_hash: body.hash, revoked_at: null, issued_at: now() });
    p.status = "APPROVED";
    p.updated_at = now();
    audit(uid, p.chapter_id, "profiles:UPDATE", p.id);
    audit(uid, p.chapter_id, "membership_cards:INSERT", body.cid);
    persist();
    return json(membershipId);
  }
  if (name === "admin_member_action" || name === "set_member_status") {
    const p = state.profiles.find((x) => x.id === body.mid);
    if (!p || !canAdmin(claims, p.chapter_id)) return errorResponse("Chapter administrator with second factor required", 403);
    if (name === "set_member_status") {
      if (!APPLIED) return errorResponse("RPC set_member_status does not exist", 404);
      if (!["APPROVED", "REJECTED", "SUSPENDED"].includes(body.status)) return errorResponse("Invalid status");
      const old = p.status; p.status = body.status; p.updated_at = now();
      if (old !== p.status) audit(uid, p.chapter_id, "profiles:UPDATE", p.id);
      persist();
      return json(null);
    }
    const action = String(body.action ?? "");
    if (action === "reject") {
      if (p.status !== "PENDING" || String(body.reason ?? "").trim().length < 3) return errorResponse("Pending member and rejection reason required");
      p.status = "REJECTED"; p.rejection_reason = String(body.reason); p.updated_at = now();
      audit(uid, p.chapter_id, "profiles:UPDATE", p.id);
    } else if (action === "revoke") {
      for (const c of state.membership_cards.filter((c) => c.member_id === p.id)) c.revoked_at = now();
    } else return errorResponse("Invalid action");
    persist();
    return json(null);
  }
  if (name === "reissue_card") {
    if (!APPLIED) return errorResponse("RPC reissue_card does not exist", 404);
    const p = state.profiles.find((x) => x.id === body.mid);
    if (!p || !canAdmin(claims, p.chapter_id)) return errorResponse("Chapter administrator with second factor required", 403);
    if (!/^[a-f0-9]{64}$/.test(String(body.hash ?? ""))) return errorResponse("Invalid card token");
    const card = state.membership_cards.find((c) => c.member_id === p.id);
    if (!card) return errorResponse("Member has no card");
    card.token_hash = body.hash;
    card.revoked_at = null;
    card.issued_at = now();
    audit(uid, p.chapter_id, "membership_cards:UPDATE", card.id);
    persist();
    return json(card.membership_id);
  }
  if (name === "touch_member") {
    const p = state.profiles.find((x) => x.id === uid);
    if (!p) return errorResponse("Not found", 404);
    p.last_seen_at = now();
    if (APPLIED) p.last_card_opened_at = now();
    persist();
    return json(null);
  }
  if (name === "touch_card_open") {
    if (!APPLIED) return errorResponse("RPC touch_card_open does not exist", 404);
    const p = state.profiles.find((x) => x.id === uid);
    if (p) { p.last_card_opened_at = now(); persist(); }
    return json(null);
  }
  if (name === "save_optional_profile") {
    if (!uid) return errorResponse("Sign in required", 401);
    const p = state.profiles.find((x) => x.id === uid);
    if (!p) return errorResponse("Not found", 404);
    const payload = body.payload ?? {};
    Object.assign(p, {
      other_names: payload.other_names ?? "", occupation: payload.occupation ?? "",
      education_level: payload.education_level ?? "", skills: payload.skills ?? [],
      languages: payload.languages ?? [], heard_via: payload.heard_via ?? "",
      directory_opt_in: !!payload.directory_opt_in, contact_visible: !!payload.contact_visible,
      private_encrypted: payload.private_encrypted ?? null, updated_at: now(),
    });
    persist();
    return json(null);
  }
  if (name === "log_my_export") {
    const p = state.profiles.find((x) => x.id === uid);
    if (p) audit(uid, p.chapter_id, "member:data_export", p.id);
    persist();
    return json(null);
  }
  if (name === "admin_growth") {
    const scoped = APPLIED ? adminChapterIds(claims) : null;
    const allow = (p: Row) => scoped === null || (p.chapter_id && scoped.includes(p.chapter_id));
    const registered = state.profiles.filter((p) => p.status !== "DRAFT" && allow(p));
    const activeCards = state.membership_cards.filter((c) => !c.revoked_at && state.profiles.find((p) => p.id === c.member_id)?.status === "APPROVED");
    const verified = activeCards.filter((c) => allow(state.profiles.find((p) => p.id === c.member_id)!));
    const active = verified.filter((c) => {
      const p = state.profiles.find((x) => x.id === c.member_id)!;
      const last = APPLIED ? [p.last_seen_at, p.last_card_opened_at].filter(Boolean).sort().at(-1) : p.last_seen_at;
      return last && Date.now() - new Date(last).getTime() < 60 * 86400000;
    });
    const chapters = state.chapters.filter((c) => scoped === null || scoped.includes(c.id)).map((c) => {
      const ps = registered.filter((p) => p.chapter_id === c.id);
      return { name: c.name, registered: ps.length, verified: verified.filter((v) => state.profiles.find((p) => p.id === v.member_id)?.chapter_id === c.id).length };
    });
    const heard = new Map<string, number>();
    for (const p of registered) { const k = p.heard_via || "Not specified"; heard.set(k, (heard.get(k) ?? 0) + 1); }
    return json({
      registered: registered.length,
      verified: verified.length,
      active: active.length,
      chapters,
      heard_via: [...heard].map(([source, members]) => ({ source, members })),
    });
  }
  if (name === "update_chapter_code") {
    const c = state.chapters.find((x) => x.id === body.cid);
    if (!c || !canAdmin(claims, c.id) || !/^[A-Z0-9]{2,8}$/.test(String(body.code ?? ""))) return errorResponse("Not allowed", 403);
    c.branch_code = body.code;
    audit(uid, c.id, "chapter:code_updated", c.id);
    persist();
    return json(null);
  }
  if (name === "record_member_fee") {
    const p = state.profiles.find((x) => x.id === body.mid);
    if (!p || !canAdmin(claims, p.chapter_id) || body.fee < 0 || !String(body.receipt ?? "").trim()) return errorResponse("Invalid fee or access", 403);
    state.fee_records.push({ id: crypto.randomUUID(), member_id: p.id, amount: body.fee, receipt_no: body.receipt, received_by: uid, created_at: now() });
    audit(uid, p.chapter_id, "member:fee_recorded", p.id);
    persist();
    return json(null);
  }
  if (name === "set_user_role" || name === "process_deletion_request") {
    if (!APPLIED) return errorResponse(`RPC ${name} does not exist`, 404);
    if (!canAdmin(claims, state.profiles.find((p) => p.id === body.target_id)?.chapter_id ?? body.chapter_id)) return errorResponse("Not allowed", 403);
    if (name === "set_user_role") {
      const existing = state.user_roles.find((r) => r.user_id === body.target_id && r.role === body.role && r.chapter_id === (body.chapter_id ?? null));
      if (!existing && body.grant !== false) state.user_roles.push({ id: crypto.randomUUID(), user_id: body.target_id, role: body.role, chapter_id: body.chapter_id ?? null });
      if (existing && body.grant === false) state.user_roles = state.user_roles.filter((r) => r !== existing);
      audit(uid, body.chapter_id ?? null, "user_roles:UPDATE", body.target_id);
    } else {
      const p = state.profiles.find((x) => x.id === body.member_id);
      if (p) {
        state.consent_records = state.consent_records.filter((c) => c.member_id !== p.id);
        state.membership_cards = state.membership_cards.filter((c) => c.member_id !== p.id);
        state.profiles = state.profiles.filter((x) => x.id !== p.id);
        state.deletion_requests = state.deletion_requests.filter((d) => d.member_id !== p.id);
        audit(uid, p.chapter_id, "member:deleted", p.id);
      }
    }
    persist();
    return json(null);
  }
  return errorResponse(`RPC not found: ${name}`, 404);
}

// ---- Storage --------------------------------------------------------------
async function handleStorage(req: Request, url: URL): Promise<Response> {
  const claims = await claimsOf(req);
  const path = decodeURIComponent(url.pathname);
  if (req.method === "POST" && path.startsWith("/storage/v1/object/sign/")) {
    const key = path.slice("/storage/v1/object/sign/".length);
    const [bucket, ...rest] = key.split("/");
    const object = rest.join("/");
    const stored = state.storage[object];
    const p = state.profiles.find((x) => x.photo_path === object);
    if (!stored || (!claims && !p) || (claims && claims.sub !== stored.owner && !canAdmin(claims, p?.chapter_id))) return errorResponse("Object not found", 404);
    return json({ signedURL: `/object/sign/${bucket}/${object}?token=local` });
  }
  if (req.method === "POST" && path.startsWith("/storage/v1/object/")) {
    if (!claims?.sub) return errorResponse("Unauthorized", 401);
    const key = path.slice("/storage/v1/object/".length);
    const [bucket, ...rest] = key.split("/");
    const object = rest.join("/");
    if (bucket !== "member-photos" || !object.startsWith(`${claims.sub}/`)) return errorResponse("Not allowed", 403);
    state.storage[object] = { body: new Uint8Array(await req.arrayBuffer()), contentType: req.headers.get("content-type") ?? "application/octet-stream", owner: claims.sub };
    persist();
    return json({ Key: `${bucket}/${object}` });
  }
  if (req.method === "GET" && (path.startsWith("/object/sign/") || path.startsWith("/storage/v1/object/sign/"))) {
    const prefix = path.startsWith("/storage/v1/object/sign/") ? "/storage/v1/object/sign/" : "/object/sign/";
    const key = path.slice(prefix.length).replace(/^[^/]+\//, "");
    const stored = state.storage[key];
    if (!stored) return errorResponse("Object not found", 404);
    return new Response(stored.body, { headers: { "content-type": stored.contentType, "Cache-Control": "private, max-age=120", "Access-Control-Allow-Origin": "*" } });
  }
  return errorResponse(`Storage endpoint not implemented: ${path}`, 404);
}

const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } });
    try {
      if (url.pathname === "/mock/grant-admin" && req.method === "POST") {
        const body = await req.json().catch(() => ({}));
        const user = createUser(String(body.phone ?? ""));
        if (!hasRole(user.id, "super_admin")) state.user_roles.push({ id: crypto.randomUUID(), user_id: user.id, role: "super_admin", chapter_id: null });
        persist();
        return json({ ok: true, userId: user.id });
      }
      if (url.pathname.startsWith("/auth/")) return await handleAuth(req, url);
      if (url.pathname.startsWith("/rest/")) return await handleRest(req, url);
      if (url.pathname.startsWith("/storage/") || url.pathname.startsWith("/object/")) return await handleStorage(req, url);
      if (url.pathname === "/health") return json({ ok: true, applied: APPLIED });
      return errorResponse("Not found", 404);
    } catch (e) {
      console.error("[mock-supabase]", e);
      return errorResponse(e instanceof Error ? e.message : "Internal error", 500);
    }
  },
});
console.log(`[mock-supabase] listening on http://127.0.0.1:${server.port} (Lovable schema applied: ${APPLIED})`);
