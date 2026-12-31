import { parseCountries, type Country } from "@/lib/countries-core";

export {
  browserCountryHint,
  e164Pattern,
  splitE164,
  toE164,
  phoneCountryOptions,
  type Country,
} from "@/lib/countries-core";

let countriesPromise: Promise<Country[]> | undefined;

/** Load the ISO country/calling-code table on demand; never on the first-load path. */
export function loadCountries(): Promise<Country[]> {
  countriesPromise ??= fetch("/assets/countries.txt", { credentials: "same-origin" })
    .then((r) => {
      if (!r.ok) throw new Error("Country list could not be loaded.");
      return r.text();
    })
    .then(parseCountries)
    .catch((error) => {
      countriesPromise = undefined;
      throw error;
    });
  return countriesPromise;
}
