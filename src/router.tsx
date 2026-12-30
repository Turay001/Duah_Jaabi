import type { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { ensureActiveQueryClient } from "@/lib/query-client-ref";
import { preloadQueryProvider } from "@/components/query-provider-lazy";
import { routeTree } from "./routeTree.gen";

// Public pages never use react-query; skip constructing its client at boot so
// the query runtime stays off their critical path. Root beforeLoad creates it
// on demand when navigating to a query-backed route.
export const QUERY_FREE_PATHS = new Set([
  "/",
  "/register",
  "/login",
  "/auth",
  "/about",
  "/privacy",
  "/terms",
]);

// Match the SSR request's path with the client's decision so hydration never
// sees a QueryClientProvider on one side and not the other.
const currentPathname = createIsomorphicFn()
  .client(() => window.location.pathname)
  .server(() => {
    try {
      return new URL(getRequest().url).pathname;
    } catch {
      return "";
    }
  });

export const getRouter = async () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  let queryClient: QueryClient | undefined;
  if (!QUERY_FREE_PATHS.has(currentPathname())) {
    // Resolve the lazy provider before SSR render / client hydration starts so
    // React never emits a streaming Suspense boundary the other side lacks.
    [queryClient] = await Promise.all([ensureActiveQueryClient(), preloadQueryProvider()]);
  }

  const router = createRouter({
    routeTree,
    // Root beforeLoad guarantees a client for query-backed routes.
    context: { queryClient: queryClient as QueryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
