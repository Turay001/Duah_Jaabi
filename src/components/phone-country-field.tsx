import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import {
  browserCountryHint,
  e164Pattern,
  loadCountries,
  splitE164,
  toE164,
  phoneCountryOptions,
  type Country,
} from "@/lib/countries";
import { reportAppError } from "@/lib/error-reporting";

/** Calling-code picker + national number. Emits E.164; no forced default country. */
export function PhoneCountryField({
  id = "global-phone",
  value,
  onChange,
  readOnly = false,
  error = "",
}: {
  id?: string;
  value: string;
  onChange: (e164: string) => void;
  readOnly?: boolean;
  error?: string;
}) {
  const [countries, setCountries] = useState<Country[]>([]);
  const [dial, setDial] = useState("");
  const [national, setNational] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [hint, setHint] = useState("");
  const [hintActive, setHintActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const emitted = useRef<string | null>(null);
  const dialRef = useRef("");
  const nationalRef = useRef("");

  const load = () => {
    if (loading || countries.length > 0) return;
    setLoading(true);
    setLoadError("");
    void loadCountries()
      .then((list) => {
        setCountries(list);
        if (!value && !dial) {
          const h = browserCountryHint(list);
          if (h) {
            dialRef.current = h.dial;
            setDial(h.dial);
            setCountryCode(h.code);
            setHint(h.code);
            setHintActive(true);
          }
        }
      })
      .catch((e) => {
        setLoadError("The phone-country list could not be loaded.");
        reportAppError(e, { boundary: "phone_country_field" });
      })
      .finally(() => setLoading(false));
  };

  // A restored phone number needs the option label immediately; otherwise wait
  // for the user to touch the field before loading the country/calling-code data.
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (value === emitted.current) return;
    const parts = splitE164(value);
    dialRef.current = parts.dial;
    nationalRef.current = parts.national;
    setDial(parts.dial);
    setNational(parts.national);
    if (countries.length) {
      const match = countries.find((c) => c.dial === parts.dial);
      if (match) setCountryCode(match.code);
    }
  }, [value, countries]);

  const dialOptions = useMemo(() => {
    return phoneCountryOptions(countries);
  }, [countries]);

  const emit = (nextDial: string, nextNational: string) => {
    dialRef.current = nextDial;
    nationalRef.current = nextNational;
    const next = nextDial ? toE164(nextDial, nextNational) : "";
    emitted.current = next;
    onChange(next);
  };

  const invalid = Boolean(value) && !e164Pattern.test(value);
  const message =
    error ||
    (invalid
      ? "Enter a valid phone number with its country code (8 to 15 digits, digits only)."
      : "");

  return (
    <div className="field">
      <label htmlFor={id}>
        {t("Phone Number (WhatsApp)")} <span className="required-tag">(required)</span>
      </label>
      <div className="phone-country-row">
        <select
          aria-label={t("Country calling code")}
          className="form-select"
          value={countryCode}
          disabled={readOnly || (loading && countries.length === 0)}
          onChange={(e) => {
            const code = e.target.value;
            const country = countries.find((c) => c.code === code);
            const next = country?.dial ?? "";
            setCountryCode(code);
            setDial(next);
            setHintActive(false);
            emit(next, nationalRef.current);
          }}
        >
          <option value="">
            {loading && countries.length === 0 ? t("Loading phone codes…") : t("Code")}
          </option>
          {dialOptions.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (+{c.dial})
            </option>
          ))}
        </select>
        <input
          id={id}
          type="tel"
          autoComplete="tel-national"
          inputMode="tel"
          value={national}
          readOnly={readOnly}
          onFocus={load}
          placeholder={t("Mobile number")}
          maxLength={20}
          aria-invalid={Boolean(message)}
          onChange={(e) => {
            const next = e.target.value.replace(/[^\d\s()-]/g, "");
            setNational(next);
            emit(dialRef.current, next);
          }}
        />
      </div>
      <small>
        {t(
          readOnly
            ? "Your account phone number (read-only)."
            : "Choose your country calling code and enter your mobile number. We store it in international format.",
        )}
        {hint && hintActive && !readOnly
          ? ` ${t("Calling code suggested from your browser language; choose another if needed.")}`
          : ""}
      </small>
      {message && <small className="error-text">{t(message)}</small>}
      {loadError && (
        <small className="error-text" role="status">
          {t(loadError)}{" "}
          <button type="button" className="text-button" onClick={load}>
            {t("Try again")}
          </button>
        </small>
      )}
    </div>
  );
}
