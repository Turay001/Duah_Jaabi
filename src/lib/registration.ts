import { z } from "zod";
import { isMinor, normalizePhone, phonePattern } from "@/lib/registration-core";
export {
  chapterForCountry,
  emptyRegistration,
  isMinor,
  normalizePhone,
  phonePattern,
} from "@/lib/registration-core";
export const phoneSchema = z
  .string()
  .trim()
  .regex(phonePattern, "Enter a phone number with its country code.");
const coreShape = {
  full_name: z.string().trim().min(2, "Enter your full name.").max(150),
  sex: z.enum(["Male", "Female"]),
  category: z.enum(["Ordinary", "Youth", "Women", "Elder"]),
  country_of_residence: z.string().trim().min(2, "Choose your country of residence.").max(100),
  residence_district: z.string().trim().max(150).optional().default(""),
  residence_region: z.string().trim().max(150).optional().default(""),
  chapter_id: z.uuid("Choose your chapter."),
  area_zone: z.string().trim().max(150).optional().default(""),
  date_of_birth: z.string().max(10),
  photo_path: z.string().max(250),
};

const dobCheck = (v: { date_of_birth: string }, ctx: z.RefinementCtx) => {
  if (v.date_of_birth) {
    const d = new Date(v.date_of_birth);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(v.date_of_birth) ||
      isNaN(d.getTime()) ||
      v.date_of_birth > new Date().toISOString().slice(0, 10) ||
      v.date_of_birth < "1900-01-01"
    )
      ctx.addIssue({
        code: "custom",
        path: ["date_of_birth"],
        message: "Enter a valid date of birth.",
      });
  }
};

/** Allows saving a section before all required fields or the photo are filled in. */
export const registrationDraftSchema = z
  .object({
    ...coreShape,
    full_name: z.string().trim().max(150),
    sex: z.string().max(10),
    country_of_residence: z.string().trim().max(100),
    residence_district: z.string().trim().max(150),
    residence_region: z.string().trim().max(150),
    chapter_id: z.string().max(40),
  })
  .superRefine(dobCheck);

export const registrationSchema = z
  .object({
    ...coreShape,
    photo_path: z.string().min(1, "Add a passport-style photograph.").max(250),
  })
  .superRefine(dobCheck);
export const consentSchema = z.object({
  terms: z.boolean(),
  privacy: z.boolean(),
  typed_name: z.string().trim().min(2).max(150),
  guardian_name: z.string().max(150),
  guardian_phone: z.string().max(20),
  guardian_consent: z.boolean(),
});
export function consentError(
  data: { full_name: string; date_of_birth: string },
  consent: z.infer<typeof consentSchema>,
) {
  if (!consent.terms || !consent.privacy) return "Please accept the terms and privacy policy.";
  if (consent.typed_name.trim().toLowerCase() !== data.full_name.trim().toLowerCase())
    return "Your typed name must match your full name.";
  if (
    isMinor(data.date_of_birth) &&
    (!consent.guardian_consent ||
      consent.guardian_name.trim().length < 2 ||
      !phoneSchema.safeParse(consent.guardian_phone).success)
  )
    return "A guardian’s name, phone and consent are required for members under 18.";
  return null;
}
export type RegistrationData = z.infer<typeof registrationSchema>;
