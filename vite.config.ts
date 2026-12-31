import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tsConfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "node:path";

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// Must match the preset choice in nitro.config.ts.
const isNetlifyBuild = process.env["NETLIFY"] === "true";

// The client build emits to Nitro's public dir, which depends on the preset. Precache only the
// shared shell so the first visit stays inside the low-bandwidth budget; route
// chunks and card assets are cached on demand by the /assets/ CacheFirst runtime rule.
const publicOutDir = isNetlifyBuild ? "dist" : ".output/public";
const shellPrecache = ["**/*.{css,js,webp,webmanifest}"];
const routeChunkIgnores = [
  "**/assets/{client,browser,phone-login,dashboard,admin,register,profile,verify._token,qrcode,sonner,about,privacy,terms,useMutation,files,route}-*.js",
  "**/assets/{admin,dashboard,profile,register,verify._token,walk-in}-*.js",
  "**/assets/{fr,kri,ff,placeholder}-*.js",
];

export default defineConfig({
  define: { __NETLIFY_BUILD__: JSON.stringify(isNetlifyBuild) },
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Avoid TanStack Start's seroval-based server-function serialization adapter
      // on the client: our SSR routes transfer plain loader data, never serverFn
      // references. Client serverFn calls still work through the generated RPC.
      "@tanstack/start-client-core/client": path.resolve("src/lib/client-hydration.ts"),
      "@tanstack/start-client-core/client-rpc": path.resolve("src/lib/client-rpc.ts"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env["PORT"] ?? 8080),
    strictPort: true,
  },
  plugins: [
    tsConfigPaths(),
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
    }),
    viteReact(),
    nitro(),
    {
      name: "pwa-register-ssr-stub",
      enforce: "pre",
      resolveId(id) {
        if (id === "virtual:pwa-register" && this.environment?.name !== "client") {
          return path.resolve("src/test/pwa-register-stub.ts");
        }
        return null;
      },
    },
    ...VitePWA({
      outDir: publicOutDir,
      registerType: "autoUpdate",
      injectRegister: null,
      devOptions: { enabled: false },
      manifest: false,
      workbox: {
        navigateFallback: null,
        globDirectory: publicOutDir,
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
  ],
});
