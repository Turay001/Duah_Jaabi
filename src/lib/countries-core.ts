// Country-independent phone helpers. The country list itself is served as a
// static asset on first interaction so it never inflates the initial JS bundle.
export type Country = { code: string; dial: string; name: string };

export const e164Pattern = /^\+[1-9]\d{7,14}$/;

// Unique international calling codes, longest first, for lossless E.164 splits
// before the full country list has been fetched.
const DIAL_CODES =
  "211;212;213;216;218;220;221;222;223;224;225;226;227;228;229;230;231;232;233;234;235;236;237;238;239;240;241;242;243;244;245;246;248;249;250;251;252;253;254;255;256;257;258;260;261;262;263;264;265;266;267;268;269;284;290;291;297;298;299;340;345;350;351;352;353;354;355;356;357;358;359;370;371;372;373;374;375;376;377;378;379;380;381;382;385;386;387;389;420;421;423;441;500;501;502;503;504;505;506;507;508;509;590;591;592;593;594;595;596;597;598;599;649;664;670;672;673;674;675;676;677;678;679;680;681;682;683;685;686;687;688;689;690;691;692;850;852;853;855;856;880;886;960;961;962;963;964;965;966;967;968;970;971;972;973;974;975;976;977;992;993;994;995;996;998;20;27;30;31;32;33;34;36;39;40;41;43;44;45;46;47;48;49;51;52;53;54;55;56;57;58;60;61;62;63;64;65;66;81;82;84;86;90;91;92;93;94;95;98;1;7"
    .split(";")
    .sort((a, b) => b.length - a.length);

export function parseCountries(raw: string): Country[] {
  return raw
    .split(";")
    .filter(Boolean)
    .map((row) => {
      const [code = "", dial = "", name = ""] = row.split("|");
      return { code, dial, name };
    });
}

export function phoneCountryOptions(countries: Country[]): Country[] {
  return countries.filter(
    (country, index) =>
      countries.findIndex(
        (candidate) => candidate.code === country.code && candidate.dial === country.dial,
      ) === index,
  );
}

/** Build E.164 from a chosen dial code and national number; strips formatting. */
export function toE164(dial: string, national: string): string {
  const d = dial.replace(/\D/g, "");
  const n = national.replace(/[\s()-]/g, "").replace(/^0+/, "");
  if (!d) return "";
  return `+${d}${n}`;
}

/** Split an E.164 number into its longest matching calling code and national part. */
export function splitE164(phone: string): { dial: string; national: string } {
  const digits = phone.trim().replace(/[\s()-]/g, "");
  if (!digits.startsWith("+")) return { dial: "", national: digits.replace(/^0+/, "") };
  const dial = DIAL_CODES.find((c) => digits.slice(1).startsWith(c)) ?? "";
  return { dial, national: dial ? digits.slice(1 + dial.length) : digits.slice(1) };
}

/** IP-free hint from the browser locale; never forces a default country. */
export function browserCountryHint(countries: Country[]): { code: string; dial: string } | null {
  if (typeof navigator === "undefined") return null;
  const locales = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
    Intl.DateTimeFormat().resolvedOptions().locale,
  ].filter(Boolean);
  for (const locale of locales) {
    const region = locale.split("-").pop()?.toUpperCase() ?? "";
    if (/^[A-Z]{2}$/.test(region)) {
      const match = countries.find((c) => c.code === region);
      if (match) return { code: match.code, dial: match.dial };
    }
  }
  return null;
}
