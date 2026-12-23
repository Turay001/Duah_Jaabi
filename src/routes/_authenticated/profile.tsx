import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { dashboardOptions } from "@/lib/member.queries";
import { saveOptionalProfile } from "@/lib/member-api.functions";
import { FormSelect } from "@/components/form-select";
import { PageError, PageNotFound } from "@/components/route-feedback";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () =>
    pageHead(
      "Complete your profile",
      "Optional details. Share only what you are comfortable with.",
    ),
  component: Profile,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

const empty = {
  other_names: "",
  // A
  birth_town: "",
  birth_district: "",
  birth_region: "",
  birth_country: "",
  nationality: "",
  tribe_clan: "",
  marital_status: "",
  spouse_name: "",
  children_count: "",
  // B
  address_line: "",
  alt_phone: "",
  email: "",
  // C
  occupation: "",
  workplace: "",
  work_address: "",
  education_level: "",
  skills: "",
  // D
  father_name: "",
  father_origin: "",
  father_status: "",
  mother_name: "",
  mother_origin: "",
  mother_status: "",
  // E
  next_of_kin_name: "",
  next_of_kin_relationship: "",
  next_of_kin_phone: "",
  next_of_kin_address: "",
  // F
  position_held: "",
  prior_fula_org: "",
  prior_fula_org_name: "",
  heard_via: "",
  serve_areas: [] as string[],
  languages: [] as string[],
  reads_fulfulde: "",
  // existing
  family: "",
  directory_opt_in: false,
  contact_visible: false,
};

const opts = (xs: string[]) => xs.map((x) => ({ value: x, label: x }));
const EDUCATION = ["None", "Primary", "Secondary", "Tertiary", "Vocational", "Islamic / Quranic"];
const HEARD_VIA = ["Friend", "Family", "Social Media", "Community Leader", "Other"];
const MARITAL = ["Single", "Married", "Divorced", "Widowed"];
const LANGUAGES = ["Fulfulde", "English", "Krio", "French", "Arabic", "Other"];
const SERVE_AREAS = ["Culture", "Youth", "Women", "Media/PR", "Education", "Business", "Welfare", "Security", "Other"];

function Profile() {
  const { data } = useQuery(dashboardOptions);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const save = useServerFn(saveOptionalProfile);
  const mutation = useMutation({
    mutationFn: (payload: any) => save({ data: payload }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-membership"] });
      void navigate({ to: "/dashboard" });
    },
    onError: () => setError("Your profile could not be saved. Please try again."),
  });

  useEffect(() => {
    if (!data) return;
    const p = data.profile as any;
    const f = (data.privateFields ?? {}) as Record<string, string>;
    setForm({
      ...empty,
      other_names: p.other_names ?? "",
      birth_town: f["birth_town"] ?? "",
      birth_district: f["birth_district"] ?? "",
      birth_region: f["birth_region"] ?? "",
      birth_country: f["birth_country"] ?? "",
      nationality: p.nationality ?? "",
      tribe_clan: f["tribe_clan"] ?? "",
      marital_status: f["marital_status"] ?? "",
      spouse_name: f["spouse_name"] ?? "",
      children_count: f["children_count"] ?? "",
      address_line: f["address_line"] ?? "",
      alt_phone: p.alt_phone ?? "",
      email: p.email ?? "",
      occupation: p.occupation ?? "",
      workplace: p.workplace ?? "",
      work_address: p.work_address ?? "",
      education_level: p.education_level ?? "",
      skills: (p.skills ?? []).join(", "),
      father_name: f["father_name"] ?? "",
      father_origin: f["father_origin"] ?? "",
      father_status: f["father_status"] ?? "",
      mother_name: f["mother_name"] ?? "",
      mother_origin: f["mother_origin"] ?? "",
      mother_status: f["mother_status"] ?? "",
      next_of_kin_name: f["next_of_kin_name"] ?? "",
      next_of_kin_relationship: f["next_of_kin_relationship"] ?? "",
      next_of_kin_phone: f["next_of_kin_phone"] ?? "",
      next_of_kin_address: f["next_of_kin_address"] ?? "",
      position_held: p.position_held ?? "",
      prior_fula_org: p.prior_fula_org === null || p.prior_fula_org === undefined ? "" : p.prior_fula_org ? "Yes" : "No",
      prior_fula_org_name: p.prior_fula_org_name ?? "",
      heard_via: p.heard_via ?? "",
      serve_areas: p.serve_areas ?? [],
      languages: p.languages ?? [],
      reads_fulfulde: p.reads_fulfulde === null || p.reads_fulfulde === undefined ? "" : p.reads_fulfulde ? "Yes" : "No",
      family: f["family"] ?? "",
      directory_opt_in: p.directory_opt_in,
      contact_visible: p.contact_visible,
    });
  }, [data]);

  const set = (k: keyof typeof empty, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const toggleList = (k: "languages" | "serve_areas", value: string) =>
    setForm((f) => {
      const list = f[k] as string[];
      return { ...f, [k]: list.includes(value) ? list.filter((x) => x !== value) : [...list, value] };
    });
  const text = (k: keyof typeof empty, label: string, extra: { type?: string; max?: number } = {}) => (
    <label className="field">
      {t(label)}
      <input type={extra.type ?? "text"} maxLength={extra.max ?? 150} value={String(form[k] ?? "")} onChange={(e) => set(k, e.target.value)} />
    </label>
  );

  return (
    <main className="page-main">
      <span className="eyebrow">{t("OPTIONAL")}</span>
      <h1>{t("Complete your profile")}</h1>
      <p className="page-intro">
        {t("Everything here is optional. Family and next-of-kin details are encrypted and visible only to you and your chapter administrators. They never appear in any directory.")}
      </p>
      {error && <div className="error-message" role="alert">{t(error)}</div>}
      <form className="panel" onSubmit={(e) => {
        e.preventDefault(); setError("");
        mutation.mutate({ ...form, languages: form.languages.join(", "), serve_areas: form.serve_areas.join(", ") });
      }}>
        <h2>{t("A. Personal Information")}</h2>
        {text("other_names", "Other Names / Nickname")}
        {text("birth_town", "Place of Birth: Town/Village")}
        {text("birth_district", "Place of Birth: District")}
        {text("birth_region", "Place of Birth: Region")}
        {text("birth_country", "Country")}
        {text("nationality", "Nationality")}
        {text("tribe_clan", "Tribe / Clan")}
        <FormSelect label="Marital Status" value={form.marital_status} onChange={(v) => set("marital_status", v)} options={opts(MARITAL)} />
        {text("spouse_name", "Name of Spouse (if married)")}
        {text("children_count", "Number of Children (if any)", { max: 10 })}

        <h2 style={{ marginTop: 24 }}>{t("B. Contact Information")}</h2>
        {text("address_line", "Current Residential Address", { max: 200 })}
        {text("alt_phone", "Alternative Phone Number", { type: "tel", max: 30 })}
        {text("email", "Email Address", { type: "email", max: 254 })}

        <h2 style={{ marginTop: 24 }}>{t("C. Occupation and Education")}</h2>
        {text("occupation", "Current Occupation")}
        {text("workplace", "Place of Work / Business Name")}
        {text("work_address", "Work Address", { max: 200 })}
        <FormSelect label="Education" value={form.education_level} onChange={(v) => set("education_level", v)} options={opts(EDUCATION)} />
        {text("skills", "Skills / Profession / Talent (separate with commas)", { max: 500 })}

        <h2 style={{ marginTop: 24 }}>{t("D. Family Information")}</h2>
        <p><small>{t("Private details (encrypted). Visible only to you and your chapter administrators.")}</small></p>
        {text("father_name", "Father's Full Name")}
        {text("father_origin", "Father's Place of Origin")}
        <FormSelect label="Father: Alive / Deceased" value={form.father_status} onChange={(v) => set("father_status", v)} options={opts(["Alive", "Deceased"])} />
        {text("mother_name", "Mother's Full Name")}
        {text("mother_origin", "Mother's Place of Origin")}
        <FormSelect label="Mother: Alive / Deceased" value={form.mother_status} onChange={(v) => set("mother_status", v)} options={opts(["Alive", "Deceased"])} />

        <h2 style={{ marginTop: 24 }}>{t("E. Next of Kin")}</h2>
        {text("next_of_kin_name", "Full Name")}
        {text("next_of_kin_relationship", "Relationship")}
        {text("next_of_kin_phone", "Phone", { type: "tel", max: 30 })}
        {text("next_of_kin_address", "Address", { max: 200 })}

        <h2 style={{ marginTop: 24 }}>{t("F. Membership Information")}</h2>
        {text("position_held", "Position Held (if any)")}
        <FormSelect label="Member of another Fula organisation before?" value={form.prior_fula_org} onChange={(v) => set("prior_fula_org", v)} options={opts(["Yes", "No"])} />
        {form.prior_fula_org === "Yes" && text("prior_fula_org_name", "If yes, name")}
        <FormSelect label="How did you hear about Duah Jaabi?" value={form.heard_via} onChange={(v) => set("heard_via", v)} options={opts(HEARD_VIA)} />
        <fieldset className="field">
          <legend>{t("Area you wish to serve in")}</legend>
          {SERVE_AREAS.map((x) => (
            <label key={x} className="check-field"><input type="checkbox" checked={form.serve_areas.includes(x)} onChange={() => toggleList("serve_areas", x)} /><span>{t(x)}</span></label>
          ))}
        </fieldset>
        <fieldset className="field">
          <legend>{t("Languages")}</legend>
          {LANGUAGES.map((x) => (
            <label key={x} className="check-field"><input type="checkbox" checked={form.languages.includes(x)} onChange={() => toggleList("languages", x)} /><span>{t(x)}</span></label>
          ))}
        </fieldset>
        <FormSelect label="Can you read/write Fulfulde?" value={form.reads_fulfulde} onChange={(v) => set("reads_fulfulde", v)} options={opts(["Yes", "No"])} />

        <h2 style={{ marginTop: 24 }}>{t("Privacy choices")}</h2>
        <label className="check-field">
          <input type="checkbox" checked={form.directory_opt_in} onChange={(e) => set("directory_opt_in", e.target.checked)} />
          <span>{t("Show my name and chapter in the member directory when it opens.")}</span>
        </label>
        <label className="check-field">
          <input type="checkbox" checked={form.contact_visible} onChange={(e) => set("contact_visible", e.target.checked)} />
          <span>{t("Let other members see my contact details.")}</span>
        </label>
        <div className="form-actions">
          <Link to="/dashboard" className="subtle-button">{t("Cancel")}</Link>
          <button className="button" disabled={mutation.isPending}>{t(mutation.isPending ? "Saving..." : "Save profile")}</button>
        </div>
      </form>
    </main>
  );
}
