import { describe, expect, it } from "vitest";

import {
  chapterForCountry,
  consentError,
  isMinor,
  normalizePhone,
  registrationSchema,
  phonePattern,
  optionalValidationError,
} from "@/lib/registration";
import { e164Pattern, phoneCountryOptions, splitE164, toE164 } from "@/lib/countries";

const chapter = "11111111-1111-4111-8111-111111111111";
const details = registrationSchema.parse({
  full_name: "Aminata Bah",
  sex: "Female",
  category: "Women",
  country_of_residence: "Sierra Leone",
  chapter_id: chapter,
  area_zone: "Congo Cross",
  date_of_birth: "",
  photo_path: "user/photo.webp",
});
const consent = {
  terms: true,
  privacy: true,
  typed_name: "Aminata Bah",
  guardian_name: "",
  guardian_phone: "",
  guardian_consent: false,
};

describe("phone numbers", () => {
  it("defaults to Sierra Leone and drops the leading zero", () => {
    expect(normalizePhone("076 123 456")).toBe("+23276123456");
  });
  it("keeps an explicit country code", () => {
    expect(normalizePhone("+44 (7700) 900123")).toBe("+447700900123");
  });
});

describe("guardian rule", () => {
  const today = new Date("2026-12-22T00:00:00Z");
  it("treats under 18 as a minor", () => {
    expect(isMinor("2010-01-01", today)).toBe(true);
  });
  it("treats 18 and over as an adult", () => {
    expect(isMinor("2008-12-21", today)).toBe(false);
  });
  it("does not require a date of birth", () => {
    expect(isMinor("", today)).toBe(false);
  });
});

describe("declaration and consent", () => {
  it("accepts a complete, matching declaration", () => {
    expect(consentError(details, consent)).toBeFalsy();
  });
  it("rejects unticked terms or privacy", () => {
    expect(consentError(details, { ...consent, terms: false })).toBeTruthy();
    expect(consentError(details, { ...consent, privacy: false })).toBeTruthy();
  });
  it("rejects a typed signature that does not match the name", () => {
    expect(consentError(details, { ...consent, typed_name: "Someone Else" })).toBeTruthy();
  });
  it("requires guardian details for under-18s", () => {
    const minor = { ...details, date_of_birth: "2015-01-01" };
    expect(consentError(minor, consent)).toBeTruthy();
    expect(
      consentError(minor, {
        ...consent,
        guardian_name: "Mariama Bah",
        guardian_phone: "+23276000000",
        guardian_consent: true,
      }),
    ).toBeFalsy();
  });
});

describe("global registration helpers", () => {
  const chapters = [
    { id: chapter, name: "Bo", international: false, branch_code: "BO" },
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "International (Diaspora)",
      international: true,
      branch_code: "INT",
    },
  ] as const;
  it("builds and splits E.164 numbers for other countries", () => {
    expect(toE164("44", "7700 900123")).toBe("+447700900123");
    expect(e164Pattern.test(toE164("224", "601 12 34 56"))).toBe(true);
    expect(splitE164("+447700900123").dial).toBe("44");
    expect(splitE164("+224601123456").dial).toBe("224");
    expect(phonePattern.test("+447700900123")).toBe(true);
    expect(e164Pattern.test("+232123")).toBe(false);
  });
  it("assigns the International chapter only outside Sierra Leone", () => {
    expect(chapterForCountry("United Kingdom", chapters)).toBe(chapters[1].id);
    expect(chapterForCountry("Guinea", chapters)).toBe(chapters[1].id);
    expect(chapterForCountry("Sierra Leone", chapters)).toBe("");
  });
  it("requires country of residence on the submit schema", () => {
    expect(
      registrationSchema.safeParse({
        ...details,
        country_of_residence: "",
      }).success,
    ).toBe(false);
    expect(
      registrationSchema.safeParse({
        ...details,
        country_of_residence: "United Kingdom",
        chapter_id: chapters[1].id,
      }).success,
    ).toBe(true);
  });
});

describe("optional field validation", () => {
  it("rejects negative children counts", () => {
    expect(optionalValidationError("A", { children_count: "-1" })?.field).toBe("children_count");
  });
  it("accepts zero or positive whole children counts", () => {
    expect(optionalValidationError("A", { children_count: "0" })).toBeNull();
    expect(optionalValidationError("A", { children_count: "3" })).toBeNull();
  });
  it("validates optional email and phones", () => {
    expect(optionalValidationError("B", { email: "not-an-email" })?.field).toBe("email");
    expect(optionalValidationError("B", { alt_phone: "123" })?.field).toBe("alt_phone");
    expect(optionalValidationError("E", { next_of_kin_phone: "123" })?.field).toBe(
      "next_of_kin_phone",
    );
  });
});

describe("phone country options", () => {
  it("keeps countries sharing a dial code as distinct unique ISO choices", () => {
    const options = phoneCountryOptions([
      { code: "GB", dial: "44", name: "United Kingdom" },
      { code: "GG", dial: "44", name: "Guernsey" },
      { code: "US", dial: "1", name: "United States" },
      { code: "CA", dial: "1", name: "Canada" },
    ]);
    expect(options.map((country) => country.code)).toEqual(["GB", "GG", "US", "CA"]);
  });
});
