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

// Never let unit tests talk to a hosted Supabase project.
const supabaseUrl = process.env["SUPABASE_URL"];
if (supabaseUrl) {
  let host: string | undefined;
  try {
    host = new URL(supabaseUrl).hostname;
  } catch {
    throw new Error("SUPABASE_URL is not a valid URL.");
  }
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error("Refusing to run tests against a non-local Supabase project.");
  }
}
