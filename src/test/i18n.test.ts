import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dictionaryFor,
  ensureLocale,
  getLocale,
  initialLocale,
  isLocale,
  setLocale,
  subscribeLocale,
  t,
} from "@/lib/i18n";
import { KEYS } from "@/lib/i18n/keys";
import { dictionary as kri } from "@/lib/i18n/kri";
import { dictionary as ff } from "@/lib/i18n/ff";
import { dictionary as fr } from "@/lib/i18n/fr";

describe("i18n", () => {
  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.lang = "en";
    await setLocale("en");
  });

  it("keeps identical key sets across all locale dictionaries", async () => {
    await Promise.all([ensureLocale("kri"), ensureLocale("ff"), ensureLocale("fr")]);
    const expected = [...KEYS].sort();
    for (const locale of ["kri", "ff", "fr"] as const) {
      expect(Object.keys(dictionaryFor(locale)).sort()).toEqual(expected);
    }
    expect(Object.keys(kri).sort()).toEqual(expected);
    expect(Object.keys(ff).sort()).toEqual(expected);
    expect(Object.keys(fr).sort()).toEqual(expected);
  });


  it("lists every literal t(...) English source string in KEYS", () => {
    const fs = require("node:fs") as typeof import("node:fs");
    const path = require("node:path") as typeof import("node:path");
    const root = path.resolve(process.cwd(), "src");
    const used = new Set<string>();
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "i18n" || entry.name === "test") continue;
          walk(file);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry.name) || entry.name.includes(".test.") || entry.name.includes(".spec.")) continue;
        const src = fs.readFileSync(file, "utf8");
        for (const m of src.matchAll(/\bt\(\s*(["'])((?:\\.|(?!\1).)*)\1/gs)) {
          const decoded = (m[2] ?? "")
            .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/\\"/g, '"')
            .replace(/\\'/g, "'")
            .replace(/\s+/g, " ")
            .trim();
          used.add(decoded);
        }
        for (const m of src.matchAll(/<FormSelect\s+label="([^"]+)"/g)) {
          if (m[1]) used.add(m[1]);
        }
        for (const m of src.matchAll(/\btext\([^,]+,\s*"([^"]+)"/g)) {
          if (m[1]) used.add(m[1]);
        }
      }
    };
    walk(root);
    const known = new Set(KEYS.map((k) => k.replace(/\s+/g, " ").trim()));
    const missing = [...used].filter((k) => !known.has(k));
    expect(missing).toEqual([]);
  });

  it("uses English source strings as keys and falls back for untranslated strings", async () => {
    await ensureLocale("kri");
    expect(t("Become a member", "kri")).toBe("Become a member");
    expect(t("A string not in any dictionary", "kri")).toBe("A string not in any dictionary");
    expect(t("Home", "fr")).toBe("Accueil");
  });

  it("validates locale codes", () => {
    expect(isLocale("kri")).toBe(true);
    expect(isLocale("fr")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("xx")).toBe(false);
  });

  it("switches locale, notifies listeners and persists the choice", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLocale(listener);
    await setLocale("fr");
    expect(getLocale()).toBe("fr");
    expect(t("Home")).toBe("Accueil");
    expect(document.documentElement.lang).toBe("fr");
    expect(localStorage.getItem("duah-jaabi:locale")).toBe("fr");
    expect(initialLocale()).toBe("fr");
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
