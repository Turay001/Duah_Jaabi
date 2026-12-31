import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { declaration } from "@/lib/config";
import { authMode } from "@/lib/auth-mode";
import { t } from "@/lib/i18n";

const PhoneFields = lazy(() =>
  import("@/components/phone-login").then((m) => ({ default: m.PhoneFields })),
);
const LateSectionContent = lazy(() =>
  import("@/components/paper-sections-late").then((m) => ({ default: m.LateSectionContent })),
);
const CountryResidenceField = lazy(() =>
  import("@/components/country-residence-field").then((m) => ({
    default: m.CountryResidenceField,
  })),
);
const PhoneCountryField = lazy(() =>
  import("@/components/phone-country-field").then((m) => ({ default: m.PhoneCountryField })),
);

import { useMemberSession } from "@/components/member-session";
import {
  getChapters,
  getDashboard,
  getDraft,
  saveOptionalProfile,
  saveRegistration,
} from "@/lib/member-api.functions";
import { useServerData } from "@/lib/use-server-data";
import {
  chapterForCountry,
  emptyRegistration,
  isMinor,
  phonePattern,
} from "@/lib/registration-core";
import {
  EDUCATION_OPTIONS,
  MARITAL_OPTIONS,
  ageFromDob,
  emptyOptional,
  optionalFromProfile,
  multiValue,
  type CoreFields,
  type OptionalFields,
  type SectionId,
} from "@/lib/paper-form-core";
import { RadioGroup, SelectField, TextField } from "@/components/paper-form-fields";
import { REGISTRATION_STEP_COUNT } from "@/lib/registration-steps";

function optionalValidationError(
  section: SectionId,
  fields: OptionalFields,
): { field: string; message: string } | null {
  if (section === "A" && fields.children_count.trim()) {
    const count = Number(fields.children_count);
    if (!/^\d+$/.test(fields.children_count.trim()) || !Number.isInteger(count) || count < 0) {
      return { field: "children_count", message: "Children count cannot be negative." };
    }
  }
  if (section === "B") {
    if (fields.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim())) {
      return { field: "email", message: "Enter a valid email address." };
    }
    if (
      fields.alt_phone.trim() &&
      (!fields.alt_phone.trim().startsWith("+") || !phonePattern.test(fields.alt_phone.trim()))
    ) {
      return {
        field: "alt_phone",
        message: "Enter an alternative phone number with its country code.",
      };
    }
  }
  if (
    section === "E" &&
    fields.next_of_kin_phone.trim() &&
    (!fields.next_of_kin_phone.trim().startsWith("+") ||
      !phonePattern.test(fields.next_of_kin_phone.trim()))
  ) {
    return {
      field: "next_of_kin_phone",
      message: "Enter the next-of-kin phone number with its country code.",
    };
  }
  return null;
}

type Draft = {
  full_name?: string | null;
  sex?: string | null;
  category?: string | null;
  chapter_id?: string | null;
  country_of_residence?: string | null;
  residence_district?: string | null;
  residence_region?: string | null;
  area_zone?: string | null;
  date_of_birth?: string | null;
  photo_path?: string | null;
  status?: string | null;
  rejection_reason?: string | null;
  phone?: string | null;
};
type Dashboard = {
  profile?: Record<string, unknown> & { phone?: string | null };
  privateFields?: Record<string, string> | null;
};
type ChapterInfo = {
  id: string;
  name: string;
  region?: string | null;
  international?: boolean;
  branch_code?: string;
};

type VerifyIntent = "continue" | "submit" | "photo";

let verifyWarmPromise: Promise<void> | null = null;

/**
 * Pre-resolve the verification lazy boundaries once in a detached container so
 * opening the verification panel mounts the region and #verify-phone in the same
 * commit. Runs on field focus or button click, never on initial page load.
 */
function warmVerifyComponents(): Promise<void> {
  if (!verifyWarmPromise) {
    verifyWarmPromise = (async () => {
      if (typeof document === "undefined") return;
      await Promise.all([
        import("@/components/phone-login"),
        import("@/components/phone-country-field"),
      ]);
      const { createRoot } = await import("react-dom/client");
      const host = document.createElement("div");
      const root = createRoot(host);
      let found = false;
      try {
        root.render(
          <Suspense fallback={null}>
            <PhoneFields global onVerified={() => undefined} />
          </Suspense>,
        );
        const deadline = Date.now() + 20000;
        while (Date.now() < deadline) {
          if (host.querySelector("#verify-phone")) {
            found = true;
            break;
          }
          await new Promise((resolve) => window.setTimeout(resolve, 25));
        }
      } finally {
        root.unmount();
      }
      if (!found) verifyWarmPromise = null;
    })().catch(() => {
      verifyWarmPromise = null;
    });
  }
  return verifyWarmPromise;
}

const fetchChapters = () => getChapters();
const fetchDraft = () => getDraft();
const fetchDashboard = () => getDashboard();

/**
 * Six-step registration wizard. Only the active step is mounted so labels and
 * file inputs never collide; field values live here so moving between steps keeps them.
 */
export function RegisterSteps({
  current,
  submitted = false,
}: {
  current: number;
  submitted?: boolean;
}) {
  const navigate = useNavigate({ from: "/register" });
  // Chapter outages must never abort SSR/hydration; the form offers a client retry.
  const chaptersQuery = useServerData(true, fetchChapters);
  const { signedIn } = useMemberSession();
  const draft = useServerData(signedIn, fetchDraft);
  const dashboard = useServerData(signedIn, fetchDashboard);
  const [details, setDetails] = useState<CoreFields>(emptyRegistration as CoreFields);
  const [optional, setOptional] = useState<OptionalFields>(emptyOptional);
  const [phoneValue, setPhoneValue] = useState("");
  const [consent, setConsent] = useState({
    terms: false,
    privacy: false,
    typed_name: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_consent: false,
  });
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingSection, setSavingSection] = useState<SectionId | null>(null);
  const [optionalErrors, setOptionalErrors] = useState<Record<string, string>>({});
  const [photoUrl, setPhotoUrl] = useState("");
  const [verifyAction, setVerifyAction] = useState<VerifyIntent | null>(null);
  const [pendingAction, setPendingAction] = useState<VerifyIntent | null>(null);
  const [submittedNow, setSubmittedNow] = useState(false);
  const [submittedStatus, setSubmittedStatus] = useState<string | null>(null);
  const touched = useRef(false);
  const hydratedFromDraft = useRef(false);
  const pendingPhoto = useRef<File | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const prevStep = useRef(current);
  const save = useServerFn(saveRegistration);
  const saveOptional = useServerFn(saveOptionalProfile);

  const chapterList = (chaptersQuery.data ?? []) as ChapterInfo[];
  const districtChapters = chapterList.filter((c) => !c.international && c.branch_code !== "INT");
  const internationalChapter = chapterList.find((c) => c.international || c.branch_code === "INT");
  const selectedChapter = chapterList.find((c) => c.id === details.chapter_id);
  const isSierraLeone = details.country_of_residence.trim().toLowerCase() === "sierra leone";
  const showLocationDetails = Boolean(details.country_of_residence.trim());
  const isSubmitted =
    submitted ||
    submittedNow ||
    draft.data?.status === "PENDING" ||
    draft.data?.status === "APPROVED";

  useEffect(() => {
    if (!draft.data || touched.current || hydratedFromDraft.current) return;
    hydratedFromDraft.current = true;
    const p = draft.data as Draft;
    setDetails({
      full_name: p.full_name ?? "",
      sex: (p.sex ?? "") as CoreFields["sex"],
      category: (p.category ?? "Ordinary") as CoreFields["category"],
      country_of_residence: p.country_of_residence ?? "",
      residence_district: p.residence_district ?? "",
      residence_region: p.residence_region ?? "",
      chapter_id: p.chapter_id ?? "",
      area_zone: p.area_zone ?? "",
      date_of_birth: p.date_of_birth ?? "",
      photo_path: p.photo_path ?? "",
    });
    setPhoneValue(p.phone ?? "");
  }, [draft.data]);

  useEffect(() => {
    if (!dashboard.data || touched.current) return;
    const d = dashboard.data as Dashboard;
    setOptional(optionalFromProfile(d.profile ?? null, d.privateFields ?? null));
  }, [dashboard.data]);

  useEffect(() => {
    if (prevStep.current !== current) {
      prevStep.current = current;
      setVerifyAction(null);
      window.scrollTo({ top: 0 });
    }
  }, [current]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "center" });
  }, [error]);

  const goToStep = (step: number) => {
    const target = Math.min(REGISTRATION_STEP_COUNT, Math.max(1, Math.trunc(step)));
    void navigate({ to: ".", search: { step: target } });
  };

  const setCore = (patch: Partial<CoreFields>) => {
    touched.current = true;
    setDetails((d) => {
      const next = { ...d, ...patch };
      if (patch.country_of_residence !== undefined) {
        next.chapter_id = chapterForCountry(patch.country_of_residence, chapterList);
      }
      return next;
    });
  };
  const setOpt = (patch: Partial<OptionalFields>) => {
    touched.current = true;
    setOptional((o) => ({ ...o, ...patch }));
  };

  async function upload(file: File) {
    if (!signedIn) {
      pendingPhoto.current = file;
      setVerifyAction("photo");
      void warmVerifyComponents();
      return;
    }
    setUploading(true);
    setError("");
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Please verify your phone number again.");
      const { compressPhoto } = await import("@/lib/files");
      const blob = await compressPhoto(file);
      const path = `${user.id}/${crypto.randomUUID()}.webp`;
      const { error: e } = await supabase.storage
        .from("member-photos")
        .upload(path, blob, { contentType: "image/webp" });
      if (e) throw new Error("Your photograph could not be uploaded. Please try again.");
      setCore({ photo_path: path });
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(URL.createObjectURL(blob));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Photo upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function persistSection(section: SectionId) {
    setSavingSection(section);
    try {
      if (phoneValue && (!phoneValue.startsWith("+") || !phonePattern.test(phoneValue))) {
        throw new Error("Enter a valid phone number with its country code.");
      }
      const { registrationDraftSchema } = await import("@/lib/registration");
      const parsed = registrationDraftSchema.safeParse(details);
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Please check your details.");
      }
      await save({
        data: {
          details: parsed.data,
          consent: {
            terms: false,
            privacy: false,
            typed_name: "Draft signature",
            guardian_name: "",
            guardian_phone: "",
            guardian_consent: false,
          },
          submit: false,
        },
      } as never);
      await saveOptional({
        data: {
          ...optional,
          languages: multiValue(optional.languages, optional.languages_other).join(", "),
          serve_areas: multiValue(optional.serve_areas, optional.serve_areas_other).join(", "),
          country_of_residence: details.country_of_residence,
          residence_district: details.residence_district,
          residence_region: details.residence_region,
          chapter_id: details.chapter_id,
          phone: phoneValue,
        },
      } as never);
      await draft.refetch();
    } finally {
      setSavingSection(null);
    }
  }

  async function saveAndContinue() {
    setError("");
    if (!phoneValue.startsWith("+") || !phonePattern.test(phoneValue)) {
      setError("Enter a valid phone number with its country code.");
      return;
    }
    if (!details.country_of_residence.trim()) {
      setError("Choose your country of residence.");
      return;
    }
    if (details.full_name.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }
    if (details.sex !== "Male" && details.sex !== "Female") {
      setError("Choose your sex.");
      return;
    }
    if (!details.chapter_id) {
      setError("Choose your chapter.");
      return;
    }
    if (!signedIn) {
      setVerifyAction("continue");
      void warmVerifyComponents();
      return;
    }
    const { registrationDraftSchema } = await import("@/lib/registration");
    const parsed = registrationDraftSchema.safeParse(details);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your details.");
      return;
    }

    setSaving(true);
    try {
      await persistSection("A");
      await dashboard.refetch();
      goToStep(6);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your registration could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function goNextOptional(section: SectionId, nextStep: number) {
    setError("");
    const optionalProblem = optionalValidationError(section, optional);
    if (optionalProblem) {
      setOptionalErrors({ [optionalProblem.field]: optionalProblem.message });
      setError(optionalProblem.message);
      return;
    }
    setOptionalErrors({});
    if (signedIn && !isSubmitted) {
      try {
        await persistSection(section);
      } catch (e) {
        // Optional steps never trap the user: keep entries in page state and move on.
        setError(e instanceof Error ? e.message : "Your registration could not be saved.");
      }
    }
    goToStep(nextStep);
  }

  async function submit() {
    setError("");
    if (saving || uploading) return;
    if (!phoneValue.startsWith("+") || !phonePattern.test(phoneValue)) {
      setError("Enter a valid phone number with its country code.");
      return;
    }
    const { registrationSchema, consentSchema, consentError } = await import("@/lib/registration");
    const parsedBeforeAuth = registrationSchema.safeParse(details);
    if (!parsedBeforeAuth.success) {
      const coreMissing =
        details.full_name.trim().length < 2 ||
        (details.sex !== "Male" && details.sex !== "Female") ||
        !details.country_of_residence.trim() ||
        !details.chapter_id;
      setError(parsedBeforeAuth.error.issues[0]?.message ?? "Please check your details.");
      if (coreMissing) goToStep(1);
      return;
    }
    const consentBeforeAuth = consentSchema.safeParse(consent);
    if (!consentBeforeAuth.success) {
      setError("Please check your declaration.");
      return;
    }
    const consentProblem = consentError(parsedBeforeAuth.data, consentBeforeAuth.data);
    if (consentProblem) {
      setError(consentProblem);
      return;
    }
    if (!signedIn) {
      setVerifyAction("submit");
      void warmVerifyComponents();
      return;
    }
    setSaving(true);
    try {
      await saveOptional({
        data: {
          ...optional,
          languages: multiValue(optional.languages, optional.languages_other).join(", "),
          serve_areas: multiValue(optional.serve_areas, optional.serve_areas_other).join(", "),
          country_of_residence: details.country_of_residence,
          residence_district: details.residence_district,
          residence_region: details.residence_region,
          chapter_id: details.chapter_id,
          phone: phoneValue,
        },
      } as never);
      await save({
        data: {
          details: parsedBeforeAuth.data,
          consent: consentBeforeAuth.data,
          submit: true,
        },
      });
      setSubmittedStatus("PENDING");
      setSubmittedNow(true);
      await dashboard.refetch();
      await draft.refetch();
      await navigate({ to: ".", search: {} });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your registration could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!signedIn || !pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    if (action === "photo") {
      const file = pendingPhoto.current;
      pendingPhoto.current = null;
      if (file) void upload(file);
      return;
    }
    void (action === "submit" ? submit() : saveAndContinue());
    // Authentication actions are intentionally dispatched once after sign-in state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, pendingAction]);

  const lockedPhone =
    (draft.data as Draft | undefined)?.phone ||
    (dashboard.data as Dashboard | undefined)?.profile?.phone ||
    "";
  const memberPhone = phoneValue || lockedPhone;

  const verifyHeading = t(
    authMode === "email"
      ? "Verify your email to save your registration."
      : "Verify your phone to save your registration.",
  );
  const verifyPanel = verifyAction ? (
    <div className="notice" role="region" aria-label={verifyHeading}>
      <h3 style={{ marginBottom: 8 }}>{verifyHeading}</h3>
      <p style={{ marginBottom: 12 }}>
        {t(
          verifyAction === "photo"
            ? "Your selected photo will upload once you are verified. Nothing is submitted yet."
            : "Your details stay on this page until you verify, then they are saved automatically.",
        )}
      </p>
      <Suspense fallback={<p>{t("Loading…")}</p>}>
        <PhoneFields
          global
          initialPhone={memberPhone}
          onVerified={() => {
            const action = verifyAction;
            setVerifyAction(null);
            setPendingAction(action);
          }}
        />
      </Suspense>
      <button type="button" className="subtle-button" onClick={() => setVerifyAction(null)}>
        {t("Cancel")}
      </button>
    </div>
  ) : null;

  const errorAlert = error ? (
    <div className="error-message" role="alert" ref={errorRef} style={{ marginTop: 16 }}>
      {t(error)}
    </div>
  ) : null;

  const chaptersUnavailable =
    !chaptersQuery.isPending && (chaptersQuery.error || chapterList.length === 0) ? (
      <div className="notice" role="status" style={{ marginTop: 16 }}>
        {chaptersQuery.error?.message?.includes("timed out")
          ? t("The chapter service is temporarily unavailable.")
          : t("We couldn't load the chapters. Please try again.")}{" "}
        <button
          type="button"
          className="text-button"
          disabled={chaptersQuery.isPending}
          onClick={() => void chaptersQuery.refetch()}
        >
          {t("Try again")}
        </button>
      </div>
    ) : null;

  const optionalActions = (section: SectionId, prevStepNumber: number, nextStep: number) => (
    <div className="form-actions wizard-actions">
      <button type="button" className="subtle-button" onClick={() => goToStep(prevStepNumber)}>
        {t("Back")}
      </button>
      <div className="wizard-actions-right">
        <button type="button" className="subtle-button" onClick={() => goToStep(nextStep)}>
          {t("Skip")}
        </button>
        <button
          type="button"
          className="button"
          disabled={saving || Boolean(savingSection)}
          onClick={() => void goNextOptional(section, nextStep)}
        >
          {t(savingSection ? "Saving…" : "Next")}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );

  if (isSubmitted) {
    const statusValue =
      draft.data?.status === "APPROVED" ? "APPROVED" : (submittedStatus ?? draft.data?.status);
    return (
      <>
        <CheckCircle2 size={42} style={{ color: "var(--primary)", marginTop: 28 }} />
        <h2>{t("You’ve taken the first step")}</h2>
        <p>
          {t(
            "Your registration is pending review by your chapter. Your membership card will appear on your dashboard after approval.",
          )}
        </p>
        <span className="status-pill">
          {t(statusValue === "APPROVED" ? "APPROVED" : "PENDING REVIEW")}
        </span>
        <div className="notice">
          {t("Want to tell us more? Complete your optional profile now, or come back later.")}
        </div>
        <div className="form-actions">
          <Link to="/dashboard" className="text-button">
            {t("Skip for now")}
          </Link>
          <Link to="/profile" className="button">
            {t("Complete your profile")}
            <ArrowRight size={16} />
          </Link>
        </div>
      </>
    );
  }

  const minor = isMinor(details.date_of_birth);

  if (current === 1) {
    return (
      <>
        <h2>{t("Tell us a little about yourself")}</h2>
        <p>
          {t(
            signedIn
              ? "These details follow the Duah Jaabi paper form. Required fields are marked. Your progress saves as you move between sections."
              : "These details follow the Duah Jaabi paper form. Required fields are marked. Your details stay on this page until you verify, then they are saved automatically.",
          )}
        </p>
        {draft.data?.status === "REJECTED" && (
          <div className="notice">
            {t("Your chapter requested changes:")}{" "}
            {(draft.data as Draft | undefined)?.rejection_reason}
          </div>
        )}
        {chaptersUnavailable}

        <div className="wizard-group" onFocusCapture={() => void warmVerifyComponents()}>
          <Suspense fallback={<p className="small-note">{t("Loading…")}</p>}>
            <CountryResidenceField
              value={details.country_of_residence}
              onChange={(country) => setCore({ country_of_residence: country })}
            />
          </Suspense>

          {showLocationDetails && isSierraLeone ? (
            <>
              <SelectField
                id="chapter_id"
                label={t("District")}
                required
                value={details.chapter_id}
                options={districtChapters.map((c) => ({ value: c.id, label: c.name }))}
                placeholder="Choose your district chapter"
                onChange={(v) => setCore({ chapter_id: v })}
              />
              <TextField
                id="region_display"
                label="Region"
                value={selectedChapter?.region ?? ""}
                readOnly
                onChange={() => undefined}
                hint={t("Shown from the selected district.")}
              />
            </>
          ) : showLocationDetails ? (
            <>
              <TextField
                id="chapter_display"
                label="Chapter"
                value={internationalChapter?.name ?? ""}
                readOnly
                onChange={() => undefined}
                hint={t("Assigned automatically from your country of residence.")}
              />
              <div className="fields-grid">
                <TextField
                  id="residence_district"
                  label="District"
                  value={details.residence_district}
                  onChange={(v) => setCore({ residence_district: v })}
                />
                <TextField
                  id="residence_region"
                  label="Region"
                  value={details.residence_region}
                  onChange={(v) => setCore({ residence_region: v })}
                />
              </div>
            </>
          ) : (
            <p className="small-note">
              {t("Select your country of residence to see your chapter.")}
            </p>
          )}

          <p className="field-group-num">10.</p>
          <Suspense fallback={<p className="small-note">{t("Loading…")}</p>}>
            <PhoneCountryField
              id="phone-display"
              value={phoneValue}
              readOnly={Boolean(lockedPhone)}
              onChange={(v) => {
                touched.current = true;
                setPhoneValue(v);
              }}
            />
          </Suspense>

          <TextField
            id="full_name"
            label="Full Name"
            value={details.full_name}
            required
            optional={false}
            maxLength={150}
            autoComplete="name"
            onChange={(v) => setCore({ full_name: v })}
          />

          <div className="fields-grid">
            <TextField
              id="date_of_birth"
              label="Date of Birth"
              type="date"
              maxLength={10}
              value={details.date_of_birth}
              onChange={(v) => setCore({ date_of_birth: v })}
              hint={t("Needed to check if you are under 18.")}
            />
            <p className="wizard-age-line">
              {t("Age")}: <strong>{ageFromDob(details.date_of_birth) || "—"}</strong>
            </p>
          </div>

          <RadioGroup
            legend="Sex"
            name="sex"
            required
            value={details.sex}
            options={["Male", "Female"]}
            onChange={(v) => setCore({ sex: v })}
          />

          <fieldset className="field paper-category">
            <legend>
              {t("Category")} <span className="required-tag">({t("Required")})</span>
            </legend>
            <div className="option-grid">
              {(["Ordinary", "Youth", "Women", "Elder"] as const).map((cat) => (
                <label className="check-field" key={cat} htmlFor={`category-${cat}`}>
                  <input
                    id={`category-${cat}`}
                    type="radio"
                    name="category"
                    checked={details.category === cat}
                    onChange={() => setCore({ category: cat })}
                  />
                  <span>{t(cat)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <TextField
            id="area_zone"
            label="Area / Zone"
            value={details.area_zone}
            onChange={(v) => setCore({ area_zone: v })}
          />

          {minor && (
            <div className="notice" role="status">
              <strong>{t("Under 18: guardian details required")}</strong>{" "}
              {t("Guardian name, phone and consent are requested in the declaration step.")}
            </div>
          )}
        </div>

        {verifyPanel}
        {errorAlert}
        <div className="form-actions wizard-actions">
          <Link to="/" className="subtle-button">
            {t("Return home")}
          </Link>
          <div className="wizard-actions-right">
            <button
              type="button"
              className="subtle-button"
              onClick={() => void goNextOptional("A", 2)}
            >
              {t("Next: optional details")}
            </button>
            <button
              type="button"
              className="button"
              disabled={saving || uploading}
              onClick={() => void saveAndContinue()}
            >
              {t(saving ? "Saving…" : "Save & continue")}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </>
    );
  }

  if (current === 2) {
    return (
      <>
        <h2>{t("Background & contact")}</h2>
        <p>
          {t("Optional step. You can fill this in now or come back to it later from your profile.")}
        </p>
        <div className="wizard-group">
          <h3 className="wizard-group-title">{t("Personal Information")}</h3>
          <p className="field-group-num">2.</p>
          <TextField
            id="other_names"
            label="Other Names / Nickname"
            value={optional.other_names}
            onChange={(v) => setOpt({ other_names: v })}
          />
          <p className="field-group-num">4.</p>
          <div className="fields-grid">
            <TextField
              id="birth_town"
              label="Place of Birth: Town/Village"
              value={optional.birth_town}
              onChange={(v) => setOpt({ birth_town: v })}
            />
            <TextField
              id="birth_district"
              label="Place of Birth: District"
              value={optional.birth_district}
              onChange={(v) => setOpt({ birth_district: v })}
            />
            <TextField
              id="birth_region"
              label="Place of Birth: Region"
              value={optional.birth_region}
              onChange={(v) => setOpt({ birth_region: v })}
            />
            <TextField
              id="birth_country"
              label="Country"
              value={optional.birth_country}
              onChange={(v) => setOpt({ birth_country: v })}
            />
          </div>
          <p className="field-group-num">5.</p>
          <div className="fields-grid">
            <TextField
              id="nationality"
              label="Nationality"
              value={optional.nationality}
              onChange={(v) => setOpt({ nationality: v })}
            />
            <TextField
              id="tribe_clan"
              label="Tribe / Clan"
              value={optional.tribe_clan}
              onChange={(v) => setOpt({ tribe_clan: v })}
            />
          </div>
          <p className="field-group-num">6.</p>
          <RadioGroup
            legend="Marital Status"
            name="marital_status"
            value={optional.marital_status}
            options={MARITAL_OPTIONS}
            onChange={(v) => setOpt({ marital_status: v })}
          />
          <p className="field-group-num">7.</p>
          <TextField
            id="spouse_name"
            label="Name of Spouse (if married)"
            value={optional.spouse_name}
            onChange={(v) => setOpt({ spouse_name: v })}
          />
          <p className="field-group-num">8.</p>
          <TextField
            id="children_count"
            label="Number of Children (if any)"
            type="number"
            maxLength={4}
            value={optional.children_count}
            error={optionalErrors["children_count"]}
            onChange={(v) => setOpt({ children_count: v })}
          />

          <h3 className="wizard-group-title">{t("Contact Information")}</h3>
          <p className="field-group-num">9.</p>
          <TextField
            id="address_line"
            label="Current Residential Address"
            value={optional.address_line}
            onChange={(v) => setOpt({ address_line: v })}
          />
          <p className="field-group-num">11.</p>
          <TextField
            id="alt_phone"
            label="Alternative Phone Number"
            type="tel"
            value={optional.alt_phone}
            error={optionalErrors["alt_phone"]}
            onChange={(v) => setOpt({ alt_phone: v })}
          />
          <p className="field-group-num">12.</p>
          <TextField
            id="email"
            label="Email Address"
            type="email"
            value={optional.email}
            error={optionalErrors["email"]}
            onChange={(v) => setOpt({ email: v })}
          />
        </div>
        {errorAlert}
        {optionalActions("A", 1, 3)}
      </>
    );
  }

  if (current === 3) {
    return (
      <>
        <h2>{t("Work & education")}</h2>
        <p>
          {t("Optional step. You can fill this in now or come back to it later from your profile.")}
        </p>
        <div className="wizard-group">
          <p className="field-group-num">13.</p>
          <TextField
            id="occupation"
            label="Current Occupation"
            value={optional.occupation}
            onChange={(v) => setOpt({ occupation: v })}
          />
          <p className="field-group-num">14.</p>
          <TextField
            id="workplace"
            label="Place of Work / Business Name"
            value={optional.workplace}
            onChange={(v) => setOpt({ workplace: v })}
          />
          <p className="field-group-num">15.</p>
          <TextField
            id="work_address"
            label="Work Address"
            value={optional.work_address}
            onChange={(v) => setOpt({ work_address: v })}
          />
          <p className="field-group-num">16.</p>
          <RadioGroup
            legend="Education"
            name="education_level"
            value={optional.education_level}
            options={EDUCATION_OPTIONS}
            onChange={(v) => setOpt({ education_level: v })}
          />
          <p className="field-group-num">17.</p>
          <TextField
            id="skills"
            label="Skills / Profession / Talent (separate with commas)"
            value={optional.skills}
            onChange={(v) => setOpt({ skills: v })}
          />
        </div>
        {errorAlert}
        {optionalActions("C", 2, 4)}
      </>
    );
  }

  if (current === 4) {
    return (
      <>
        <h2>{t("Family & next of kin")}</h2>
        <p>
          {t("Optional step. You can fill this in now or come back to it later from your profile.")}
        </p>
        <div className="wizard-group">
          <Suspense fallback={<p className="small-note">{t("Loading…")}</p>}>
            <LateSectionContent section="D" optional={optional} set={setOpt} />
            <LateSectionContent
              section="E"
              optional={optional}
              set={setOpt}
              errors={optionalErrors}
            />
          </Suspense>
        </div>
        {errorAlert}
        {optionalActions("D", 3, 5)}
      </>
    );
  }

  if (current === 5) {
    return (
      <>
        <h2>{t("Membership & languages")}</h2>
        <p>
          {t(
            "Optional membership, language and service questions (items 23–29). Your Area / Zone and District were entered in step 1.",
          )}
        </p>
        <div className="wizard-group">
          <Suspense fallback={<p className="small-note">{t("Loading…")}</p>}>
            <LateSectionContent section="F" optional={optional} set={setOpt} />
          </Suspense>
        </div>
        {errorAlert}
        {optionalActions("F", 4, 6)}
      </>
    );
  }

  return (
    <>
      <h2>{t("A shared commitment")}</h2>
      <p>
        {t(
          "Add your photograph, then read the declaration and confirm your choices. Nothing is selected for you.",
        )}
      </p>
      <label className="field">
        {t("Passport-style photograph (required)")}
        {photoUrl && <img className="photo-thumb" src={photoUrl} alt="Your photograph" />}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={uploading}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
          }}
        />
        <small>
          {t(
            uploading
              ? "Compressing and uploading…"
              : details.photo_path
                ? "Photograph saved. You can choose another."
                : "Required to submit. JPG, PNG or WebP. We compress it to save your data. On a slow network, wait for the upload to finish, then try again if it fails.",
          )}
        </small>
      </label>
      <div className="declaration">{t(declaration)}</div>
      <label className="check-field">
        <input
          type="checkbox"
          checked={consent.terms}
          onChange={(e) => setConsent((c) => ({ ...c, terms: e.target.checked }))}
        />
        <span>
          {t("I agree to the")} <Link to="/terms">{t("terms of membership")}</Link>.
        </span>
      </label>
      <label className="check-field">
        <input
          type="checkbox"
          checked={consent.privacy}
          onChange={(e) => setConsent((c) => ({ ...c, privacy: e.target.checked }))}
        />
        <span>
          {t("I have read and accept the")} <Link to="/privacy">{t("privacy policy")}</Link>.
        </span>
      </label>
      <label className="field">
        {t("Type your full name to sign")}
        <input
          value={consent.typed_name}
          maxLength={150}
          onChange={(e) => setConsent((c) => ({ ...c, typed_name: e.target.value }))}
        />
        <small>{t("Your declaration date is recorded when you submit.")}</small>
      </label>
      {isMinor(details.date_of_birth) && (
        <>
          <div className="notice">
            {t("Guardian consent is required because you are under 18.")}
          </div>
          <label className="field">
            {t("Guardian full name")}
            <input
              value={consent.guardian_name}
              maxLength={150}
              onChange={(e) => setConsent((c) => ({ ...c, guardian_name: e.target.value }))}
            />
          </label>
          <label className="field">
            {t("Guardian phone number")}
            <input
              type="tel"
              value={consent.guardian_phone}
              maxLength={20}
              onChange={(e) => setConsent((c) => ({ ...c, guardian_phone: e.target.value }))}
            />
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={consent.guardian_consent}
              onChange={(e) => setConsent((c) => ({ ...c, guardian_consent: e.target.checked }))}
            />
            {t("My guardian consents to this membership.")}
          </label>
        </>
      )}
      {verifyPanel}
      {chaptersUnavailable}
      {errorAlert}
      <div className="form-actions wizard-actions">
        <button type="button" className="subtle-button" onClick={() => goToStep(1)}>
          {t("Back to details")}
        </button>
        <div className="wizard-actions-right">
          <button
            type="button"
            className="button"
            disabled={saving || uploading}
            onClick={() => void submit()}
          >
            {t(saving ? "Submitting…" : "Submit registration")}
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </>
  );
}
