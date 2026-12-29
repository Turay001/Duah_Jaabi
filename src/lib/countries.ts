// Compact ISO country list with international calling codes. Loaded lazily only
// on global registration / profile screens; no heavy phone-metadata dependency.
// Format: CODE|DIAL|Name;...
const RAW =
  "AF|93|Afghanistan;AX|358|Åland Islands;AL|355|Albania;DZ|213|Algeria;AS|1|American Samoa;AD|376|Andorra;AO|244|Angola;AI|264|Anguilla;AQ|672|Antarctica;AG|1|Antigua and Barbuda;AR|54|Argentina;AM|374|Armenia;AW|297|Aruba;AU|61|Australia;AT|43|Austria;AZ|994|Azerbaijan;BS|1|Bahamas;BH|973|Bahrain;BD|880|Bangladesh;BB|1|Barbados;BY|375|Belarus;BE|32|Belgium;BZ|501|Belize;BJ|229|Benin;BM|441|Bermuda;BT|975|Bhutan;BO|591|Bolivia;BQ|599|Bonaire, Sint Eustatius and Saba;BA|387|Bosnia and Herzegovina;BW|267|Botswana;BV|47|Bouvet Island;BR|55|Brazil;IO|246|British Indian Ocean Territory;BN|673|Brunei Darussalam;BG|359|Bulgaria;BF|226|Burkina Faso;BI|257|Burundi;CV|238|Cabo Verde;KH|855|Cambodia;CM|237|Cameroon;CA|1|Canada;KY|345|Cayman Islands;CF|236|Central African Republic;TD|235|Chad;CL|56|Chile;CN|86|China;CX|61|Christmas Island;CC|61|Cocos (Keeling) Islands;CO|57|Colombia;KM|269|Comoros;CG|242|Congo;CD|243|Congo, Democratic Republic of the;CK|682|Cook Islands;CR|506|Costa Rica;CI|225|Côte d'Ivoire;HR|385|Croatia;CU|53|Cuba;CW|599|Curaçao;CY|357|Cyprus;CZ|420|Czechia;DK|45|Denmark;DJ|253|Djibouti;DM|1|Dominica;DO|1|Dominican Republic;EC|593|Ecuador;EG|20|Egypt;SV|503|El Salvador;GQ|240|Equatorial Guinea;ER|291|Eritrea;EE|372|Estonia;SZ|268|Eswatini;ET|251|Ethiopia;FK|500|Falkland Islands;FO|298|Faroe Islands;FJ|679|Fiji;FI|358|Finland;FR|33|France;GF|594|French Guiana;PF|689|French Polynesia;TF|262|French Southern Territories;GA|241|Gabon;GM|220|Gambia;GE|995|Georgia;DE|49|Germany;GH|233|Ghana;GI|350|Gibraltar;GR|30|Greece;GL|299|Greenland;GD|1|Grenada;GP|590|Guadeloupe;GU|1|Guam;GT|502|Guatemala;GG|44|Guernsey;GN|224|Guinea;GW|245|Guinea-Bissau;GY|592|Guyana;HT|509|Haiti;HM|672|Heard Island and McDonald Islands;VA|379|Holy See;HN|504|Honduras;HK|852|Hong Kong;HU|36|Hungary;IS|354|Iceland;IN|91|India;ID|62|Indonesia;IR|98|Iran;IQ|964|Iraq;IE|353|Ireland;IM|44|Isle of Man;IL|972|Israel;IT|39|Italy;JM|1|Jamaica;JP|81|Japan;JE|44|Jersey;JO|962|Jordan;KZ|7|Kazakhstan;KE|254|Kenya;KI|686|Kiribati;KP|850|Korea, Democratic People's Republic of;KR|82|Korea, Republic of;KW|965|Kuwait;KG|996|Kyrgyzstan;LA|856|Lao People's Democratic Republic;LV|371|Latvia;LB|961|Lebanon;LS|266|Lesotho;LR|231|Liberia;LY|218|Libya;LI|423|Liechtenstein;LT|370|Lithuania;LU|352|Luxembourg;MO|853|Macao;MG|261|Madagascar;MW|265|Malawi;MY|60|Malaysia;MV|960|Maldives;ML|223|Mali;MT|356|Malta;MH|692|Marshall Islands;MQ|596|Martinique;MR|222|Mauritania;MU|230|Mauritius;YT|262|Mayotte;MX|52|Mexico;FM|691|Micronesia;MD|373|Moldova;MC|377|Monaco;MN|976|Mongolia;ME|382|Montenegro;MS|664|Montserrat;MA|212|Morocco;MZ|258|Mozambique;MM|95|Myanmar;NA|264|Namibia;NR|674|Nauru;NP|977|Nepal;NL|31|Netherlands;NC|687|New Caledonia;NZ|64|New Zealand;NI|505|Nicaragua;NE|227|Niger;NG|234|Nigeria;NU|683|Niue;NF|672|Norfolk Island;MK|389|North Macedonia;MP|1|Northern Mariana Islands;NO|47|Norway;OM|968|Oman;PK|92|Pakistan;PW|680|Palau;PS|970|Palestine, State of;PA|507|Panama;PG|675|Papua New Guinea;PY|595|Paraguay;PE|51|Peru;PH|63|Philippines;PN|64|Pitcairn;PL|48|Poland;PT|351|Portugal;PR|1|Puerto Rico;QA|974|Qatar;RE|262|Réunion;RO|40|Romania;RU|7|Russian Federation;RW|250|Rwanda;BL|590|Saint Barthélemy;SH|290|Saint Helena, Ascension and Tristan da Cunha;KN|1|Saint Kitts and Nevis;LC|1|Saint Lucia;MF|590|Saint Martin;PM|508|Saint Pierre and Miquelon;VC|1|Saint Vincent and the Grenadines;WS|685|Samoa;SM|378|San Marino;ST|239|Sao Tome and Principe;SA|966|Saudi Arabia;SN|221|Senegal;RS|381|Serbia;SC|248|Seychelles;SL|232|Sierra Leone;SG|65|Singapore;SX|1|Sint Maarten;SK|421|Slovakia;SI|386|Slovenia;SB|677|Solomon Islands;SO|252|Somalia;ZA|27|South Africa;GS|500|South Georgia and the South Sandwich Islands;SS|211|South Sudan;ES|34|Spain;LK|94|Sri Lanka;SD|249|Sudan;SR|597|Suriname;SJ|47|Svalbard and Jan Mayen;SE|46|Sweden;CH|41|Switzerland;SY|963|Syrian Arab Republic;TW|886|Taiwan;TJ|992|Tajikistan;TZ|255|Tanzania;TH|66|Thailand;TL|670|Timor-Leste;TG|228|Togo;TK|690|Tokelau;TO|676|Tonga;TT|1|Trinidad and Tobago;TN|216|Tunisia;TR|90|Türkiye;TM|993|Turkmenistan;TC|649|Turks and Caicos Islands;TV|688|Tuvalu;UG|256|Uganda;UA|380|Ukraine;AE|971|United Arab Emirates;GB|44|United Kingdom;UM|1|United States Minor Outlying Islands;US|1|United States;UY|598|Uruguay;UZ|998|Uzbekistan;VU|678|Vanuatu;VE|58|Venezuela;VN|84|Viet Nam;VG|284|Virgin Islands (British);VI|340|Virgin Islands (U.S.);WF|681|Wallis and Futuna;EH|212|Western Sahara;YE|967|Yemen;ZM|260|Zambia;ZW|263|Zimbabwe";

export type Country = { code: string; dial: string; name: string };

export const COUNTRIES: Country[] = RAW.split(";")
  .filter(Boolean)
  .map((row) => {
    const [code = "", dial = "", name = ""] = row.split("|");
    return { code, dial, name };
  });

export const COUNTRY_NAMES = COUNTRIES.map((c) => c.name);

export function countryDial(code: string): string {
  return COUNTRIES.find((c) => c.code === code.toUpperCase())?.dial ?? "";
}

/** IP-free hint from the browser locale; never forces a default country. */
export function browserCountryHint(): { code: string; dial: string } | null {
  if (typeof navigator === "undefined") return null;
  const locales = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
    Intl.DateTimeFormat().resolvedOptions().locale,
  ].filter(Boolean);
  for (const locale of locales) {
    const region = locale.split("-").pop()?.toUpperCase() ?? "";
    if (/^[A-Z]{2}$/.test(region)) {
      const match = COUNTRIES.find((c) => c.code === region);
      if (match) return { code: match.code, dial: match.dial };
    }
  }
  return null;
}

export const e164Pattern = /^\+[1-9]\d{7,14}$/;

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
  const codes = [...new Set(COUNTRIES.map((c) => c.dial))].sort((a, b) => b.length - a.length);
  const dial = codes.find((c) => digits.slice(1).startsWith(c)) ?? "";
  return { dial, national: dial ? digits.slice(1 + dial.length) : digits.slice(1) };
}
