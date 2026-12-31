import { isMinor } from "@/lib/registration-core";

export type SectionId = "A" | "B" | "C" | "D" | "E" | "F";

export const SECTIONS: { id: SectionId; title: string; range: string }[] = [
  { id: "A", title: "Personal Information", range: "1 – 8" },
  { id: "B", title: "Contact Information", range: "9 – 12" },
  { id: "C", title: "Occupation and Education", range: "13 – 17" },
  { id: "D", title: "Family Information", range: "18, 19" },
  { id: "E", title: "Next of Kin", range: "20 – 22" },
  { id: "F", title: "Membership Information", range: "23 – 29" },
];

export type CoreFields = {
  full_name: string;
  sex: string;
  category: "Ordinary" | "Youth" | "Women" | "Elder";
  country_of_residence: string;
  residence_district: string;
  residence_region: string;
  chapter_id: string;
  area_zone: string;
  date_of_birth: string;
  photo_path: string;
};

export const emptyCore: CoreFields = {
  full_name: "",
  sex: "",
  category: "Ordinary",
  country_of_residence: "",
  residence_district: "",
  residence_region: "",
  chapter_id: "",
  area_zone: "",
  date_of_birth: "",
  photo_path: "",
};

export type OptionalFields = {
  // A
  other_names: string;
  birth_town: string;
  birth_district: string;
  birth_region: string;
  birth_country: string;
  nationality: string;
  tribe_clan: string;
  marital_status: string;
  spouse_name: string;
  children_count: string;
  // B
  address_line: string;
  alt_phone: string;
  email: string;
  // C
  occupation: string;
  workplace: string;
  work_address: string;
  education_level: string;
  skills: string;
  // D
  father_name: string;
  father_origin: string;
  father_status: string;
  mother_name: string;
  mother_origin: string;
  mother_status: string;
  // E
  next_of_kin_name: string;
  next_of_kin_relationship: string;
  next_of_kin_phone: string;
  next_of_kin_address: string;
  // F
  position_held: string;
  prior_fula_org: string;
  prior_fula_org_name: string;
  heard_via: string;
  heard_via_other: string;
  serve_areas: string;
  serve_areas_other: string;
  languages: string;
  languages_other: string;
  reads_fulfulde: string;
  // Profile visibility toggles (not on the paper form)
  directory_opt_in: boolean;
  contact_visible: boolean;
};

export const emptyOptional: OptionalFields = {
  other_names: "",
  birth_town: "",
  birth_district: "",
  birth_region: "",
  birth_country: "",
  nationality: "",
  tribe_clan: "",
  marital_status: "",
  spouse_name: "",
  children_count: "",
  address_line: "",
  alt_phone: "",
  email: "",
  occupation: "",
  workplace: "",
  work_address: "",
  education_level: "",
  skills: "",
  father_name: "",
  father_origin: "",
  father_status: "",
  mother_name: "",
  mother_origin: "",
  mother_status: "",
  next_of_kin_name: "",
  next_of_kin_relationship: "",
  next_of_kin_phone: "",
  next_of_kin_address: "",
  position_held: "",
  prior_fula_org: "",
  prior_fula_org_name: "",
  heard_via: "",
  heard_via_other: "",
  serve_areas: "",
  serve_areas_other: "",
  languages: "",
  languages_other: "",
  reads_fulfulde: "",
  directory_opt_in: false,
  contact_visible: false,
};

export const SECTION_FIELDS: Record<SectionId, (keyof OptionalFields)[]> = {
  A: [
    "other_names",
    "birth_town",
    "birth_district",
    "birth_region",
    "birth_country",
    "nationality",
    "tribe_clan",
    "marital_status",
    "spouse_name",
    "children_count",
  ],
  B: ["address_line", "alt_phone", "email"],
  C: ["occupation", "workplace", "work_address", "education_level", "skills"],
  D: [
    "father_name",
    "father_origin",
    "father_status",
    "mother_name",
    "mother_origin",
    "mother_status",
  ],
  E: ["next_of_kin_name", "next_of_kin_relationship", "next_of_kin_phone", "next_of_kin_address"],
  F: [
    "position_held",
    "prior_fula_org",
    "prior_fula_org_name",
    "heard_via",
    "serve_areas",
    "serve_areas_other",
    "languages",
    "languages_other",
    "reads_fulfulde",
  ],
};

export const CORE_SECTION_FIELDS: Record<SectionId, (keyof CoreFields)[]> = {
  A: ["full_name", "sex", "date_of_birth"],
  B: ["country_of_residence", "chapter_id", "residence_district", "residence_region", "area_zone"],
  C: [],
  D: [],
  E: [],
  F: [],
};

export const EDUCATION_OPTIONS = [
  "None",
  "Primary",
  "Secondary",
  "Tertiary",
  "Vocational",
  "Islamic / Quranic",
];
export const MARITAL_OPTIONS = ["Single", "Married", "Divorced", "Widowed"];
export const HEARD_VIA_OPTIONS = ["Friend", "Family", "Social Media", "Community Leader", "Other"];
export const SERVE_AREA_OPTIONS = [
  "Culture",
  "Youth",
  "Women",
  "Media/PR",
  "Education",
  "Business",
  "Welfare",
  "Security",
  "Other",
];
export const LANGUAGE_OPTIONS = ["Fulfulde", "English", "Krio", "French", "Arabic", "Other"];

/** Printed wording from docs/form-field-map.md, used by "Print my form". */
export const PRINT_LABELS: Record<string, string> = {
  full_name: "1. Full Name",
  other_names: "2. Other Names / Nickname",
  date_of_birth: "3. Date of Birth",
  sex: "3. Sex",
  birth_town: "4. Place of Birth: Town/Village",
  birth_district: "4. Place of Birth: District",
  birth_region: "4. Place of Birth: Region",
  birth_country: "4. Country",
  nationality: "5. Nationality",
  tribe_clan: "5. Tribe / Clan",
  marital_status: "6. Marital Status",
  spouse_name: "7. Name of Spouse (if married)",
  children_count: "8. Number of Children (if any)",
  address_line: "9. Current Residential Address",
  area_zone: "9. Area / Zone",
  country_of_residence: "9. Country of residence",
  chapter_id: "9. District",
  residence_district: "9. District",
  residence_region: "9. Region",
  phone: "10. Phone Number (WhatsApp)",
  alt_phone: "11. Alternative Phone Number",
  email: "12. Email Address",
  occupation: "13. Current Occupation",
  workplace: "14. Place of Work / Business Name",
  work_address: "15. Work Address",
  education_level: "16. Education",
  skills: "17. Skills / Profession / Talent",
  father_name: "18. Father's Full Name",
  father_origin: "18. Father's Place of Origin",
  father_status: "18. Father: Alive / Deceased",
  mother_name: "19. Mother's Full Name",
  mother_origin: "19. Mother's Place of Origin",
  mother_status: "19. Mother: Alive / Deceased",
  next_of_kin_name: "20. Full Name",
  next_of_kin_relationship: "21. Relationship",
  next_of_kin_phone: "21. Phone",
  next_of_kin_address: "22. Address",
  position_held: "24. Position Held (if any)",
  prior_fula_org: "25. Member of another Fula organisation before?",
  prior_fula_org_name: "25. If yes, name",
  heard_via: "26. How did you hear about Duah Jaabi?",
  serve_areas: "27. Area you wish to serve in",
  languages: "28. Languages",
  reads_fulfulde: "29. Can you read/write Fulfulde?",
};

/** Encrypted fields are printed only when the viewer is the member themselves. */
export const ENCRYPTED_FIELDS = new Set<string>([
  "birth_town",
  "birth_district",
  "birth_region",
  "birth_country",
  "tribe_clan",
  "marital_status",
  "spouse_name",
  "children_count",
  "address_line",
  "father_name",
  "father_origin",
  "father_status",
  "mother_name",
  "mother_origin",
  "mother_status",
  "next_of_kin_name",
  "next_of_kin_relationship",
  "next_of_kin_phone",
  "next_of_kin_address",
]);

export function optionalFromProfile(
  profile: Record<string, unknown> | null | undefined,
  privateFields: Record<string, string> | null | undefined,
): OptionalFields {
  const p = profile ?? {};
  const priv = privateFields ?? {};
  const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
  const arr = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  const serve = arr(p["serve_areas"]);
  const langs = arr(p["languages"]);
  return {
    ...emptyOptional,
    other_names: str(p["other_names"]),
    nationality: str(p["nationality"]),
    alt_phone: str(p["alt_phone"]),
    email: str(p["email"]),
    occupation: str(p["occupation"]),
    workplace: str(p["workplace"]),
    work_address: str(p["work_address"]),
    education_level: str(p["education_level"]),
    skills: arr(p["skills"]).join(", "),
    heard_via: str(p["heard_via"]),
    position_held: str(p["position_held"]),
    prior_fula_org: p["prior_fula_org"] == null ? "" : p["prior_fula_org"] ? "Yes" : "No",
    prior_fula_org_name: str(p["prior_fula_org_name"]),
    reads_fulfulde: p["reads_fulfulde"] == null ? "" : p["reads_fulfulde"] ? "Yes" : "No",
    serve_areas: serve.filter((x) => x !== "Other").join(","),
    serve_areas_other: serve.includes("Other") ? "Other" : "",
    languages: langs.filter((x) => x !== "Other").join(","),
    languages_other: langs.includes("Other") ? "Other" : "",
    directory_opt_in: Boolean(p["directory_opt_in"]),
    contact_visible: Boolean(p["contact_visible"]),
    // Encrypted fields (only available to the member or chapter admins)
    birth_town: str(priv["birth_town"]),
    birth_district: str(priv["birth_district"]),
    birth_region: str(priv["birth_region"]),
    birth_country: str(priv["birth_country"]),
    tribe_clan: str(priv["tribe_clan"]),
    marital_status: str(priv["marital_status"]),
    spouse_name: str(priv["spouse_name"]),
    children_count: str(priv["children_count"]),
    address_line: str(priv["address_line"]),
    father_name: str(priv["father_name"]),
    father_origin: str(priv["father_origin"]),
    father_status: str(priv["father_status"]),
    mother_name: str(priv["mother_name"]),
    mother_origin: str(priv["mother_origin"]),
    mother_status: str(priv["mother_status"]),
    next_of_kin_name: str(priv["next_of_kin_name"]),
    next_of_kin_relationship: str(priv["next_of_kin_relationship"]),
    next_of_kin_phone: str(priv["next_of_kin_phone"]),
    next_of_kin_address: str(priv["next_of_kin_address"]),
  };
}

export function multiValue(csv: string, other: string) {
  const values = csv
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (other && !values.includes("Other")) values.push("Other");
  return values;
}

export function completedSections(
  core: CoreFields,
  optional: OptionalFields,
  declarationDone: boolean,
): number {
  const filled = (v: string) => v.trim().length > 0;
  const done: Record<SectionId, boolean> = {
    A: filled(core.full_name) && filled(core.sex) && filled(optional.other_names),
    B:
      filled(core.country_of_residence) && filled(core.chapter_id) && filled(optional.address_line),
    C: filled(optional.occupation),
    D: filled(optional.father_name) || filled(optional.mother_name),
    E: filled(optional.next_of_kin_name),
    F: filled(optional.position_held) || filled(optional.heard_via),
  };
  return SECTIONS.filter((s) => done[s.id]).length + (declarationDone ? 1 : 0);
}

export function ageFromDob(dob: string, today = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return "";
  const birth = new Date(`${dob}T12:00:00Z`);
  if (isNaN(birth.getTime())) return "";
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const m = today.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < birth.getUTCDate())) age--;
  return age >= 0 && age < 130 ? String(age) : "";
}

export { isMinor };
