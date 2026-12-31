import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CountryResidenceField } from "@/components/country-residence-field";
import { PhoneCountryField } from "@/components/phone-country-field";
import { SIERRA_LEONE_DISTRICT_FALLBACK } from "@/components/three-step-register-form";

vi.mock("@/lib/countries", () => ({
  browserCountryHint: () => ({ code: "GB", dial: "44" }),
  e164Pattern: /^\+[1-9]\d{7,14}$/,
  loadCountries: vi.fn(async () => [
    { code: "GB", dial: "44", name: "United Kingdom" },
    { code: "GG", dial: "44", name: "Guernsey" },
    { code: "US", dial: "1", name: "United States" },
  ]),
  phoneCountryOptions: (countries: Array<{ code: string; dial: string; name: string }>) =>
    countries,
  splitE164: (phone: string) => ({
    dial: phone.startsWith("+44") ? "44" : "",
    national: phone.startsWith("+44") ? phone.slice(3) : "",
  }),
  toE164: (dial: string, national: string) => `+${dial}${national.replace(/\D/g, "")}`,
}));

describe("registration dropdown UI", () => {
  it("provides all 16 Sierra Leone district chapter choices", () => {
    expect(SIERRA_LEONE_DISTRICT_FALLBACK).toHaveLength(16);
    expect(SIERRA_LEONE_DISTRICT_FALLBACK.map((district) => district.name)).toEqual([
      "Bombali",
      "Falaba",
      "Koinadugu",
      "Tonkolili",
      "Kambia",
      "Karene",
      "Port Loko",
      "Bo",
      "Bonthe",
      "Moyamba",
      "Pujehun",
      "Kailahun",
      "Kenema",
      "Kono",
      "Western Area Rural",
      "Western Area Urban",
    ]);
  });
  it("loads countries into a native select and emits an exact country", async () => {
    const onChange = vi.fn();
    render(<CountryResidenceField value="" onChange={onChange} />);

    const select = screen.getByRole("combobox", { name: /country of residence/i });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "United Kingdom" })).toBeTruthy(),
    );
    fireEvent.change(select, { target: { value: "United Kingdom" } });
    expect(onChange).toHaveBeenCalledWith("United Kingdom");
  });

  it("uses ISO country values when dial codes are shared", async () => {
    const onChange = vi.fn();
    render(<PhoneCountryField id="phone-test" value="" onChange={onChange} />);

    const select = screen.getByRole("combobox", { name: "Country calling code" });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Guernsey (+44)" })).toBeTruthy(),
    );
    fireEvent.change(screen.getByPlaceholderText("Mobile number"), { target: { value: "7700" } });
    fireEvent.change(select, { target: { value: "GG" } });
    expect(onChange).toHaveBeenCalledWith("+447700");
  });
});
