// Generates compact static override files (only strings translated away from
// their English key) consumed by Home's non-hydrated inline language switcher.
// Run with: bun scripts/build-locales.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dictionary as fr } from "../src/lib/i18n/fr.ts";
import { dictionary as kri } from "../src/lib/i18n/kri.ts";
import { dictionary as ff } from "../src/lib/i18n/ff.ts";

export function overridesOf(dictionary) {
  const out = {};
  for (const [key, value] of Object.entries(dictionary)) {
    if (typeof value === "string" && value !== key) out[key] = value;
  }
  return out;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "locales");
mkdirSync(outDir, { recursive: true });
for (const [code, dict] of [
  ["fr", fr],
  ["kri", kri],
  ["ff", ff],
]) {
  writeFileSync(join(outDir, `${code}.json`), JSON.stringify(overridesOf(dict), null, 2) + "\n");
}
