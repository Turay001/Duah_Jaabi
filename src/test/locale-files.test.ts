import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dictionary as fr } from "@/lib/i18n/fr";
import { dictionary as kri } from "@/lib/i18n/kri";
import { dictionary as ff } from "@/lib/i18n/ff";

function overridesOf(dictionary: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(dictionary)) {
    if (typeof value === "string" && value !== key) out[key] = value;
  }
  return out;
}

describe("static locale override files (public/locales)", () => {
  it("match the dictionaries' non-English overrides so Home inline switching stays in sync", () => {
    for (const [code, dict] of [
      ["fr", fr],
      ["kri", kri],
      ["ff", ff],
    ] as const) {
      const raw = readFileSync(join(process.cwd(), "public", "locales", `${code}.json`), "utf8");
      expect(JSON.parse(raw)).toEqual(overridesOf(dict));
    }
  });
});
