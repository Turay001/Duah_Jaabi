// English source strings are translation keys. Add locale dictionaries here.
export type Locale = 'en' | 'kri' | 'ff' | 'fr';
const dictionaries: Partial<Record<Locale, Record<string, string>>> = { en: {} };
export function t(key: string, locale: Locale = 'en') { return dictionaries[locale]?.[key] ?? key; }
