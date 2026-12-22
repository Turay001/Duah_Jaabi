import { KEYS, type TranslationKey } from "./keys";

export type Dictionary = Record<string, string>;

/**
 * Builds a complete dictionary from English source strings as keys.
 * Locale dictionaries override only reviewed strings; unreviewed strings stay
 * in English so no community language is published without community review.
 */
export function placeholderDictionary(
  overrides: Partial<Record<TranslationKey, string>> = {},
): Dictionary {
  const dictionary: Dictionary = {};
  for (const key of KEYS) {
    dictionary[key] = overrides[key] ?? key;
  }
  return dictionary;
}
