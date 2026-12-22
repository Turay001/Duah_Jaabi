import { describe, expect, it } from "vitest";

import { consentError, isMinor, normalizePhone, registrationSchema } from "@/lib/registration";

const chapter = "11111111-1111-4111-8111-111111111111";
const details = registrationSchema.parse({
  full_name: "Aminata Bah",
  sex: "Female",
  category: "Women",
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
