export async function registerOffline() {
  if (!("serviceWorker" in navigator)) return;
  const host = location.hostname.toLowerCase();
  const preview =
    /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(host.split(".")[0] ?? "") &&
    /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
  const blocked =
    !import.meta.env.PROD ||
    window.self !== window.top ||
    preview ||
    /^project--.+-dev\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host) ||
    /(^|\.)(lovableproject\.com|lovableproject-dev\.com|beta\.lovable\.dev)$/.test(host) ||
    new URLSearchParams(location.search).get("sw") === "off";
  if (blocked) {
    for (const r of await navigator.serviceWorker.getRegistrations())
      if (
        new URL(
          r.active?.scriptURL ?? r.installing?.scriptURL ?? r.waiting?.scriptURL ?? location.href,
        ).pathname === "/sw.js"
      )
        await r.unregister();
    return;
  }
  // Defer precaching until the first paint has settled so it never competes
  // with the LCP image/CSS on a slow connection.
  await new Promise<void>((resolve) => {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", () => resolve(), { once: true });
  });
  await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  // The NetworkFirst navigate rule in vite.config.ts caches the HTML response
  // during the initial navigation; a separate cache.add() would duplicate that
  // download and push first-load bytes over the budget.
}
export async function clearMemberCache() {
  const { clearOfflineCard } = await import("@/lib/card-cache");
  clearOfflineCard();
  if ("caches" in window)
    for (const name of await caches.keys())
      if (name.startsWith("duah-card") || name.startsWith("workbox-runtime-"))
        await caches.delete(name);
}
