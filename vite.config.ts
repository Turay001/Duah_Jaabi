// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// The client build emits to .output/public (Nitro's public dir). Precache only the
// shared shell so the first visit stays inside the low-bandwidth budget; route
// chunks and card assets are cached on demand by the /assets/ CacheFirst runtime rule.
const shellPrecache = ["**/*.{css,js,webp,webmanifest}"];
const routeChunkIgnores = [
  "**/assets/{client,browser,phone-login,dashboard,admin,register,profile,verify._token,qrcode,sonner,about,privacy,terms,useMutation,files,route}-*.js",
  "**/assets/{admin,dashboard,profile,register,verify._token}-*.js",
  "**/assets/{fr,kri,ff,placeholder}-*.js",
];

export default defineConfig({
  vite: {
    plugins: VitePWA({
      outDir: ".output/public",
      registerType: "autoUpdate",
      injectRegister: null,
      devOptions: { enabled: false },
      manifest: false,
      workbox: {
        navigateFallback: null,
        globDirectory: ".output/public",
        globPatterns: shellPrecache,
        globIgnores: routeChunkIgnores,
        additionalManifestEntries: [
          { url: "duah-jaabi-logo.webp", revision: sha256("public/duah-jaabi-logo.webp") },
          { url: "manifest.webmanifest", revision: sha256("public/manifest.webmanifest") },
        ],
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.mode === "navigate" &&
              !url.pathname.startsWith("/~oauth") &&
              !url.pathname.startsWith("/verify/"),
            handler: "NetworkFirst",
            options: { networkTimeoutSeconds: 5 },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: { cacheName: "duah-card-assets" },
          },
        ],
      },
    }).map((plugin) => ({
      ...plugin,
      applyToEnvironment: (env: { name: string }) => env.name === "client",
    })),
  },
  tanstackStart: {
    server: { entry: "server" },
  },
});
