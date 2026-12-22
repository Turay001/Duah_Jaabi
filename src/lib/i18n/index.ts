// English source strings are translation keys. Add locale dictionaries here so
// future locale dictionaries need no component rewrites.
import type { Dictionary } from "./placeholder";

export type Locale = "en" | "kri" | "ff" | "fr";

export const LOCALES: { code: Locale; label: string }[] = [
  { code: "en", label: "English" },
  { code: "kri", label: "Krio" },
  { code: "ff", label: "Fulfulde" },
  { code: "fr", label: "Français" },
];

const STORAGE_KEY = "duah-jaabi:locale";
const dictionaries: Partial<Record<Locale, Dictionary>> = { en: {} };
const listeners = new Set<() => void>();
let currentLocale: Locale = "en";

const loaders: Record<Exclude<Locale, "en">, () => Promise<{ dictionary: Dictionary }>> = {
  kri: () => import("./kri"),
  ff: () => import("./ff"),
  fr: () => import("./fr"),
};

export function isLocale(value: string): value is Locale {
  return LOCALES.some((l) => l.code === value);
}

export function getLocale(): Locale {
  return currentLocale;
}

export function t(key: string, locale: Locale = currentLocale): string {
  return dictionaries[locale]?.[key] ?? key;
}

export function dictionaryFor(locale: Locale): Dictionary {
  return dictionaries[locale] ?? {};
}

export async function ensureLocale(locale: Locale): Promise<void> {
  if (locale === "en" || dictionaries[locale]) return;
  dictionaries[locale] = (await loaders[locale]()).dictionary;
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function setLocale(locale: Locale): Promise<void> {
  await ensureLocale(locale);
  currentLocale = locale;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Storage blocked; the choice still applies for this tab.
    }
    document.documentElement.lang = locale;
  }
  for (const listener of listeners) listener();
}

export function initialLocale(): Locale {
  if (typeof window === "undefined") return "en";
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && isLocale(stored)) return stored;
  } catch {
    // Ignore storage errors.
  }
  const preferred = (navigator.languages ?? [navigator.language]).map(
    (l) => l.toLowerCase().split("-")[0],
  );
  for (const lang of preferred) {
    if (lang && isLocale(lang)) return lang;
  }
  return "en";
}
