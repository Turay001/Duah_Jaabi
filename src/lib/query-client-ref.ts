import type { QueryClient } from "@tanstack/react-query";

// Keeps @tanstack/react-query off the public first-load path while still
// providing one QueryClient per request for query-backed routes and sign-out.
let active: QueryClient | null = null;
let pending: Promise<QueryClient> | null = null;

export function getActiveQueryClient(): QueryClient | null {
  return active;
}

export async function ensureActiveQueryClient(): Promise<QueryClient> {
  // One client per request on the server: never share cached data across users.
  if (typeof window === "undefined") {
    const { QueryClient } = await import("@tanstack/react-query");
    return new QueryClient();
  }
  if (active) return active;
  pending ??= import("@tanstack/react-query").then(({ QueryClient }) => {
    active = new QueryClient();
    return active;
  });
  return pending;
}

export async function clearActiveQueryClient() {
  if (!active) return;
  await active.cancelQueries();
  active.clear();
}
