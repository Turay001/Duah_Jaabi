import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import type { Country } from "@/lib/countries";

/** Searchable country-of-residence field; country data loads on demand. */
export function CountryResidenceField({
  value,
  onChange,
  error = "",
}: {
  value: string;
  onChange: (country: string) => void;
  error?: string;
}) {
  const [countries, setCountries] = useState<Country[]>([]);
  const [query, setQuery] = useState(value);

  useEffect(() => {
    let active = true;
    void import("@/lib/countries").then((m) => {
      if (active) setCountries(m.COUNTRIES);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const q = query.trim().toLowerCase();
  const matches = q ? countries.filter((c) => c.name.toLowerCase().includes(q)) : countries;

  return (
    <div className="field">
      <label htmlFor="country_of_residence">
        {t("Country of residence")} <span className="required-tag">(required)</span>
      </label>
      <input
        id="country_of_residence"
        type="search"
        list="country-residence-options"
        value={query}
        maxLength={100}
        autoComplete="country-name"
        placeholder={t("Search for your country")}
        aria-invalid={Boolean(error)}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          const exact = countries.find((c) => c.name.toLowerCase() === next.trim().toLowerCase());
          onChange(exact ? exact.name : "");
        }}
      />
      <datalist id="country-residence-options">
        {matches.map((c) => (
          <option key={c.code} value={c.name} />
        ))}
      </datalist>
      <select
        aria-label={t("Choose your country of residence from the list")}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setQuery(e.target.value);
        }}
      >
        <option value="">{t("Choose a country")}</option>
        {matches.map((c) => (
          <option key={c.code} value={c.name}>
            {c.name}
          </option>
        ))}
      </select>
      <small>
        {t(
          "Members outside Sierra Leone join the International (Diaspora) chapter. Email sign-in works worldwide.",
        )}
      </small>
      {error && <small className="error-text">{t(error)}</small>}
    </div>
  );
}
