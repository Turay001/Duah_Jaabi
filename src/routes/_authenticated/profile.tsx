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
  occupation: "",
  education_level: "",
  skills: "",
  languages: "",
  heard_via: "",
  tribe_clan: "",
  marital_status: "",
  spouse_name: "",
  next_of_kin_name: "",
  next_of_kin_phone: "",
  directory_opt_in: false,
  contact_visible: false,
};
const opts = (xs: string[]) => xs.map((x) => ({ value: x, label: x }));

function Profile() {
  const { data } = useQuery(dashboardOptions);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const save = useServerFn(saveOptionalProfile);
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-membership"] });
      void navigate({ to: "/dashboard" });
    },
    onError: () => setError("Your profile could not be saved. Please try again."),
  });

  useEffect(() => {
    if (!data) return;
    const p = data.profile,
      f = (data.privateFields ?? {}) as Record<string, string>;
    setForm({
      other_names: p.other_names ?? "",
      occupation: p.occupation ?? "",
      education_level: p.education_level ?? "",
      skills: p.skills.join(", "),
      languages: p.languages.join(", "),
      heard_via: p.heard_via ?? "",
      tribe_clan: f["tribe_clan"] ?? "",
      marital_status: f["marital_status"] ?? "",
      spouse_name: f["spouse_name"] ?? "",
      next_of_kin_name: f["next_of_kin_name"] ?? "",
      next_of_kin_phone: f["next_of_kin_phone"] ?? "",
      directory_opt_in: p.directory_opt_in,
      contact_visible: p.contact_visible,
    });
  }, [data]);

  const set = (k: keyof typeof empty, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const text = (
    k: keyof typeof empty,
    label: string,
    extra: { type?: string; max?: number } = {},
  ) => (
    <label className="field">
      {t(label)}
      <input
        type={extra.type ?? "text"}
        maxLength={extra.max ?? 150}
        value={String(form[k])}
        onChange={(e) => set(k, e.target.value)}
      />
    </label>
  );

  return (
    <main className="page-main">
      <span className="eyebrow">{t("OPTIONAL")}</span>
      <h1>{t("Complete your profile")}</h1>
      <p className="page-intro">
        {t(
          "Everything here is optional. Family and next-of-kin details are encrypted and visible only to you and your chapter administrators. They never appear in any directory.",
        )}
      </p>
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          mutation.mutate({ data: form });
        }}
      >
        {text("other_names", "Other names")}
        {text("occupation", "Occupation")}
        <FormSelect
          label="Education level"
          value={form.education_level}
          onChange={(v) => set("education_level", v)}
          options={opts(["Primary", "Secondary", "Vocational", "University", "Postgraduate"])}
        />
        {text("skills", "Skills (separate with commas)", { max: 500 })}
        {text("languages", "Languages (separate with commas)", { max: 300 })}
        <FormSelect
          label="How did you hear about us?"
          value={form.heard_via}
          onChange={(v) => set("heard_via", v)}
          options={opts([
            "Friend or family",
            "Mosque or community event",
            "Social media",
            "Radio",
            "Chapter leader",
            "Other",
          ])}
        />
        <h2 style={{ marginTop: 24 }}>{t("Private details (encrypted)")}</h2>
        {text("tribe_clan", "Tribe / clan")}
        <FormSelect
          label="Marital status"
          value={form.marital_status}
          onChange={(v) => set("marital_status", v)}
          options={opts(["Single", "Married", "Widowed", "Divorced"])}
        />
        {text("spouse_name", "Spouse name")}
        {text("next_of_kin_name", "Next of kin: name")}
        {text("next_of_kin_phone", "Next of kin: phone", { type: "tel", max: 20 })}
        <h2 style={{ marginTop: 24 }}>{t("Privacy choices")}</h2>
        <label className="check-field">
          <input
            type="checkbox"
            checked={form.directory_opt_in}
            onChange={(e) => set("directory_opt_in", e.target.checked)}
          />
          <span>{t("Show my name and chapter in the member directory when it opens.")}</span>
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={form.contact_visible}
            onChange={(e) => set("contact_visible", e.target.checked)}
          />
          <span>{t("Let other members see my contact details.")}</span>
        </label>
        <div className="form-actions">
          <Link to="/dashboard" className="subtle-button">
            {t("Cancel")}
          </Link>
          <button className="button" disabled={mutation.isPending}>
            {t(mutation.isPending ? "Saving…" : "Save profile")}
          </button>
        </div>
      </form>
    </main>
  );
}
