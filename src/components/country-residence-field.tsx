import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { loadCountries, type Country } from "@/lib/countries";
import { reportAppError } from "@/lib/error-reporting";

/** Searchable country-of-residence field; country data loads on first interaction. */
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
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = () => {
    if (loaded || loading) return;
    setLoading(true);
    setLoadError("");
    void loadCountries()
      .then((list) => {
        setCountries(list);
        setLoaded(true);
      })
      .catch((e) => {
        setLoadError("The country list could not be loaded.");
        reportAppError(e, { boundary: "country_residence_field" });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="field">
      <label htmlFor="country_of_residence">
        {t("Country of residence")} <span className="required-tag">(required)</span>
      </label>
      <select
        id="country_of_residence"
        className="form-select"
        value={value}
        autoComplete="country-name"
        aria-invalid={Boolean(error)}
        disabled={loading && countries.length === 0}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">
          {loading && countries.length === 0 ? t("Loading countries…") : t("Choose a country")}
        </option>
        {countries.map((country) => (
          <option key={country.code} value={country.name}>
            {country.name}
          </option>
        ))}
      </select>
      <small>
        {t(
          "Members outside Sierra Leone join the International (Diaspora) chapter. Email sign-in works worldwide.",
        )}
      </small>
      {loadError && (
        <small className="error-text" role="status">
          {t(loadError)}{" "}
          <button type="button" className="text-button" onClick={load}>
            {t("Try again")}
          </button>
        </small>
      )}
      {error && <small className="error-text">{t(error)}</small>}
    </div>
  );
}
