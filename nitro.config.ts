import { defineConfig } from "nitro";

// Netlify sets NETLIFY=true in its builds. Every other build targets Cloudflare.
export default defineConfig({
  preset: process.env["NETLIFY"] === "true" ? "netlify" : "cloudflare_module",
  compatibilityDate: "2026-12-22",
});
