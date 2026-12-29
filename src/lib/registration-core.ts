// Framework-free helpers so the phone verification screen does not load zod.
export const phonePattern = /^\+[1-9]\d{7,14}$/;

export function normalizePhone(input: string) {
  const p = input.replace(/[\s()-]/g, "");
  return p.startsWith("+") ? p : `+232${p.replace(/^0/, "")}`;
}

export function isMinor(dob: string, today = new Date()) {
  if (!dob) return false;
  const birth = new Date(`${dob}T12:00:00Z`);
  const threshold = new Date(today);
  threshold.setUTCFullYear(threshold.getUTCFullYear() - 18);
  return birth > threshold;
}

export const emptyRegistration = {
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

export function chapterForCountry(
  country: string,
  chapters: readonly { id: string; international?: boolean; branch_code?: string }[],
): string {
  if (!country.trim()) return "";
  if (country.trim().toLowerCase() === "sierra leone") return "";
  return chapters.find((c) => c.international || c.branch_code === "INT")?.id ?? "";
}
