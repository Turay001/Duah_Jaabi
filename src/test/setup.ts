import "@testing-library/jest-dom/vitest";

// Vitest 4's jsdom environment does not expose localStorage on this runtime.
if (typeof window !== "undefined" && !window.localStorage) {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
}

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Never let unit tests target a production/unsafe Supabase project.
// Local Supabase is always allowed. Hosted Supabase is allowed only when the
// project ref matches SUPABASE_PROJECT_REF_ALLOWED and is not the blocked
// production ref.
const supabaseUrl = process.env["SUPABASE_URL"];
if (supabaseUrl) {
  let host = "";
  try {
    host = new URL(supabaseUrl).hostname.toLowerCase();
  } catch {
    throw new Error("SUPABASE_URL is not a valid URL.");
  }
  const isLocal = host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
  if (!isLocal) {
    const refMatch = /^([a-z0-9-]+)\.supabase\.co$/i.exec(host);
    const ref = refMatch?.[1]?.toLowerCase() ?? "";
    const allowed = (process.env["SUPABASE_PROJECT_REF_ALLOWED"] ?? "").trim().toLowerCase();
    const blocked = (process.env["SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED"] ?? "").trim().toLowerCase();
    if (!ref) {
      throw new Error(
        "Refusing to run tests: hosted SUPABASE_URL host is not a verifiable <ref>.supabase.co URL.",
      );
    }
    if (blocked && ref === blocked) {
      throw new Error(
        `Refusing to run tests against the blocked production project ref (${ref}). Use the staging project.`,
      );
    }
    if (!allowed) {
      throw new Error(
        "Refusing to run tests against hosted Supabase without SUPABASE_PROJECT_REF_ALLOWED. Set the staging project ref in .env.local.",
      );
    }
    if (ref !== allowed) {
      throw new Error(
        `Refusing to run tests against project ref "${ref}" because it does not match SUPABASE_PROJECT_REF_ALLOWED.`,
      );
    }
  }
}
