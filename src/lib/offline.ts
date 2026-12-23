export async function registerOffline() {
  if (import.meta.env.DEV) return;
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  // The Workbox navigate rule caches HTML; do not duplicate downloads.
  const { registerSW } = await import("virtual:pwa-register");
  registerSW({ immediate: false });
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
