/**
 * Lightweight session presence for the site shell. Keeps @supabase/supabase-js
 * out of the initial bundle on public pages; auth-protected routes load the SDK
 * through their own route chunks.
 */
export const AUTH_EVENT = "duah-jaabi:auth";

const SESSION_KEY = /^sb-.+-auth-token$/;

export function notifyAuthChange(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_EVENT));
}

export function detectSignedIn(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !SESSION_KEY.test(key)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as { access_token?: unknown };
        if (typeof parsed.access_token === "string" && parsed.access_token.length > 0) return true;
      } catch {
        // Corrupt session entry is not a signed-in user.
      }
    }
  } catch {
    // Storage blocked; protected routes still verify the session server-side.
  }
  return false;
}

export function subscribeAuthPresence(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (!e.key || SESSION_KEY.test(e.key)) onChange();
  };
  window.addEventListener(AUTH_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(AUTH_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
