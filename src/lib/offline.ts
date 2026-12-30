export async function registerOffline() {
  if (import.meta.env.DEV) return;
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  // Defer non-critical PWA registration off the first-load critical path so
  // workbox-window never competes with the LCP / transfer budget on slow links.
  const start = () => {
    // The Workbox navigate rule caches HTML; do not duplicate downloads.
    void import("virtual:pwa-register").then(({ registerSW }) => registerSW({ immediate: false }));
  };
  window.setTimeout(start, 12000);
}

export async function clearMemberCache() {
  const { clearOfflineCard } = await import("@/lib/card-cache");
  clearOfflineCard();
  if (typeof window === "undefined" || !("caches" in window)) return;
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((name) => name.startsWith("duah-card") || name.startsWith("workbox"))
      .map((name) => caches.delete(name)),
  );
}
