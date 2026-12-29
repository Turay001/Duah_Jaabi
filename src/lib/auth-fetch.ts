/**
 * Attaches the Supabase access token to same-origin server function requests
 * without pulling @tanstack/react-start's client middleware / seroval runtime
 * into the initial public shell. CSRF protection remains provided by TanStack
 * Start's default server function middleware (src/start.ts is intentionally
 * absent).
 */
import { detectSignedIn } from "@/lib/auth-presence";

let installed = false;

export function installAuthFetch() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (!url.includes("/_serverFn/") || !detectSignedIn()) {
      return nativeFetch(input, init);
    }
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return nativeFetch(input, init);

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
    return nativeFetch(input, { ...init, headers });
  };
}
