// Local preview bridge for the Nitro Netlify build.
// Mirrors Netlify's `preferStatic: true` catch-all function: static files in
// dist/ are served directly, and everything else runs through the generated
// Netlify function handler (SSR + server functions).
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import handler from "../.netlify/functions-internal/server/server.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

Bun.serve({
  hostname: HOST,
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url);
    let rel;
    try {
      rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    } catch {
      rel = "";
    }
    if (rel && !rel.startsWith("..")) {
      const file = path.resolve(DIST, rel);
      if (file.startsWith(DIST + path.sep) && existsSync(file) && statSync(file).isFile()) {
        return new Response(readFileSync(file), {
          headers: {
            "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
          },
        });
      }
    }
    return await handler(request);
  },
});

console.log(`Netlify preview (static + SSR) at http://${HOST}:${PORT}`);
