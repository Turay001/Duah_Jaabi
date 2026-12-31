import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { declaration } from "@/lib/config";
import { t } from "@/lib/i18n";
import { useMemberSession } from "@/components/member-session";
import { CheckboxGroup, RadioGroup, SelectField, TextField } from "@/components/paper-form-fields";
import {
  EDUCATION_OPTIONS,
  MARITAL_OPTIONS,
  SERVE_AREA_OPTIONS,
  LANGUAGE_OPTIONS,
  ageFromDob,
  emptyOptional,
  type OptionalFields,
  type CoreFields,
  multiValue,
} from "@/lib/paper-form-core";
import {
  chapterForCountry,
  emptyRegistration,
  isMinor,
  phonePattern,
} from "@/lib/registration-core";
import {
  getChapters,
  getDraft,
  getDashboard,
  saveOptionalProfile,
  saveRegistration,
} from "@/lib/member-api.functions";
import { useServerData } from "@/lib/use-server-data";

const CountryResidenceField = lazy(() =>
  import("@/components/country-residence-field").then((m) => ({
    default: m.CountryResidenceField,
  })),
);
const PhoneCountryField = lazy(() =>
  import("@/components/phone-country-field").then((m) => ({
    default: m.PhoneCountryField,
  })),
);
const PhoneFields = lazy(() =>
  import("@/components/phone-login").then((m) => ({ default: m.PhoneFields })),
);

type ChapterInfo = {
  id: string;
  name: string;
  region?: string | null;
  international?: boolean;
  branch_code?: string;
};

export const SIERRA_LEONE_DISTRICT_FALLBACK: ChapterInfo[] = [
  { id: "BOM", name: "Bombali", region: "Northern Province", branch_code: "BOM" },
  { id: "FAL", name: "Falaba", region: "Northern Province", branch_code: "FAL" },
  { id: "KOI", name: "Koinadugu", region: "Northern Province", branch_code: "KOI" },
  { id: "TON", name: "Tonkolili", region: "Northern Province", branch_code: "TON" },
  { id: "KAM", name: "Kambia", region: "North West Province", branch_code: "KAM" },
  { id: "KAR", name: "Karene", region: "North West Province", branch_code: "KAR" },
  { id: "POL", name: "Port Loko", region: "North West Province", branch_code: "POL" },
  { id: "BO", name: "Bo", region: "Southern Province", branch_code: "BO" },
  { id: "BON", name: "Bonthe", region: "Southern Province", branch_code: "BON" },
  { id: "MOY", name: "Moyamba", region: "Southern Province", branch_code: "MOY" },
  { id: "PUJ", name: "Pujehun", region: "Southern Province", branch_code: "PUJ" },
  { id: "KAI", name: "Kailahun", region: "Eastern Province", branch_code: "KAI" },
  { id: "KEN", name: "Kenema", region: "Eastern Province", branch_code: "KEN" },
  { id: "KON", name: "Kono", region: "Eastern Province", branch_code: "KON" },
  { id: "WAR", name: "Western Area Rural", region: "Western Area", branch_code: "WAR" },
  { id: "WAU", name: "Western Area Urban", region: "Western Area", branch_code: "WAU" },
];

const STORAGE_KEY = "duah-jaabi-three-step-draft";

export function ThreeStepRegisterForm({
  current,
  submitted = false,
}: {
  current: number;
  submitted?: boolean;
}) {
  const navigate = useNavigate({ from: "/register" });
  const { signedIn } = useMemberSession();
  const chaptersQuery = useServerData(true, () => getChapters());
  const draft = useServerData(signedIn, () => getDraft());
  const dashboard = useServerData(signedIn, () => getDashboard());
  const save = useServerFn(saveRegistration);
  const saveOptional = useServerFn(saveOptionalProfile);
  const [details, setDetails] = useState<CoreFields>(emptyRegistration as CoreFields);
  const [optional, setOptional] = useState<OptionalFields>(emptyOptional);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState({
    terms: false,
    privacy: false,
    typed_name: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_consent: false,
  });
  const [formNo, setFormNo] = useState("");
  const [formDate, setFormDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [declarationDate, setDeclarationDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [photoUrl, setPhotoUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [submittedNow, setSubmittedNow] = useState(false);
  const [signatureMode, setSignatureMode] = useState<"typed" | "drawn">("typed");
  const [signatureDone, setSignatureDone] = useState(false);
  const [officialMode, setOfficialMode] = useState(false);
  const [verifyAction, setVerifyAction] = useState<"submit" | "photo" | null>(null);
  const [pendingAction, setPendingAction] = useState<"submit" | "photo" | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pendingPhotoRef = useRef<File | null>(null);

  const chapters = (chaptersQuery.data ?? []) as ChapterInfo[];
  const districtChapters = chapters.filter(
    (chapter) => !chapter.international && chapter.branch_code !== "INT",
  );
  const districtOptions =
    districtChapters.length > 0 ? districtChapters : SIERRA_LEONE_DISTRICT_FALLBACK;
  const internationalChapter = chapters.find(
    (chapter) => chapter.international || chapter.branch_code === "INT",
  );
  const isSierraLeone = details.country_of_residence.trim().toLowerCase() === "sierra leone";
  const minor = isMinor(details.date_of_birth);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      setFormNo(`DJ-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);
      return;
    }
    try {
      const value = JSON.parse(saved) as {
        details?: CoreFields;
        optional?: OptionalFields;
        phone?: string;
        consent?: typeof consent;
        formNo?: string;
        formDate?: string;
        declarationDate?: string;
      };
      if (value.details) setDetails(value.details);
      if (value.optional) setOptional(value.optional);
      if (value.phone) setPhone(value.phone);
      if (value.consent) setConsent(value.consent);
      if (value.formNo) setFormNo(value.formNo);
      if (value.formDate) setFormDate(value.formDate);
      if (value.declarationDate) setDeclarationDate(value.declarationDate);
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const timer = window.setTimeout(() => {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          details,
          optional,
          phone,
          consent,
          formNo,
          formDate,
          declarationDate,
        }),
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [details, optional, phone, consent, formNo, formDate, declarationDate]);

  useEffect(() => {
    setConsent((current) =>
      current.typed_name.trim() === "" ? { ...current, typed_name: details.full_name } : current,
    );
  }, [details.full_name]);

  useEffect(() => {
    if (!signedIn || !pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    if (action === "submit") void submit();
    if (action === "photo" && pendingPhotoRef.current) {
      const file = pendingPhotoRef.current;
      pendingPhotoRef.current = null;
      void uploadPhoto(file);
    }
  }, [signedIn, pendingAction]);

  const setCore = (patch: Partial<CoreFields>) => {
    setDetails((current) => {
      const next = { ...current, ...patch };
      if (patch.country_of_residence !== undefined) {
        next.chapter_id = chapterForCountry(patch.country_of_residence, chapters);
      }
      return next;
    });
  };
  const setOpt = (patch: Partial<OptionalFields>) => {
    setOptional((current) => ({ ...current, ...patch }));
  };

  const resetForm = () => {
    setDetails(emptyRegistration as CoreFields);
    setOptional(emptyOptional);
    setPhone("");
    setConsent({
      terms: false,
      privacy: false,
      typed_name: "",
      guardian_name: "",
      guardian_phone: "",
      guardian_consent: false,
    });
    setFormNo(`DJ-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);
    setFormDate(new Date().toISOString().slice(0, 10));
    setDeclarationDate(new Date().toISOString().slice(0, 10));
    setSignatureDone(false);
    setOfficialMode(false);
    setSubmittedNow(false);
    window.localStorage.removeItem(STORAGE_KEY);
  };

  const loadTestData = () => {
    if (import.meta.env.PROD) return;
    setDetails({
      full_name: "Aminata QA Bah",
      sex: "Female",
      category: "Ordinary",
      country_of_residence: "Sierra Leone",
      residence_district: "Western Area Urban",
      residence_region: "Western Area",
      chapter_id:
        chapters.find((chapter) => chapter.branch_code === "WAU")?.id ??
        internationalChapter?.id ??
        "",
      area_zone: "Congo Cross",
      date_of_birth: "1990-04-12",
      photo_path: details.photo_path,
    });
    setOptional({
      ...emptyOptional,
      birth_town: "Freetown",
      nationality: "Sierra Leonean",
      tribe_clan: "Fula",
      marital_status: "Married",
      spouse_name: "QA Spouse",
      children_count: "2",
      address_line: "Congo Cross",
      alt_phone: "+23276000000",
      email: "qa@example.test",
      occupation: "Teacher",
      workplace: "Community School",
      work_address: "Freetown",
      education_level: "Tertiary",
      skills: "Teaching, Administration",
    });
    setPhone("+23276123456");
  };

  const goToStep = (step: number) => {
    void navigate({ to: ".", search: { step } });
  };

  const validateStepOne = () => {
    if (!details.full_name.trim()) return "Enter your full name.";
    if (!details.sex) return "Choose your sex.";
    if (!phonePattern.test(phone)) return "Enter a valid WhatsApp phone number.";
    if (!details.country_of_residence) return "Choose your country of residence.";
    if (!details.chapter_id) return "Choose or confirm your chapter.";
    if (
      optional.children_count &&
      (!/^\d+$/.test(optional.children_count) || Number(optional.children_count) < 0)
    )
      return "Children count cannot be negative.";
    if (optional.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(optional.email))
      return "Enter a valid email address.";
    if (optional.alt_phone && !phonePattern.test(optional.alt_phone))
      return "Enter an alternative phone number with its country code.";
    return "";
  };

  const validateStepTwo = () => {
    if (optional.next_of_kin_phone && !phonePattern.test(optional.next_of_kin_phone))
      return "Enter the next-of-kin phone number with its country code.";
    return "";
  };

  const nextStep = (step: number, validator: () => string) => {
    const problem = validator();
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    goToStep(step);
  };

  async function persistDraft() {
    if (!signedIn) return;
    await save({
      data: {
        details: { ...details, phone } as never,
        consent: {
          terms: false,
          privacy: false,
          typed_name: "Draft signature",
          guardian_name: "",
          guardian_phone: "",
          guardian_consent: false,
        },
        submit: false,
      } as never,
    });
    await saveOptional({
      data: {
        ...optional,
        country_of_residence: details.country_of_residence,
        residence_district: details.residence_district,
        residence_region: details.residence_region,
        chapter_id: details.chapter_id,
        phone,
      } as never,
    });
  }

  async function uploadPhoto(file: File) {
    if (!signedIn) {
      pendingPhotoRef.current = file;
      setVerifyAction("photo");
      return;
    }
    setUploading(true);
    setError("");
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) throw new Error("Please verify your email again.");
      const { compressPhoto } = await import("@/lib/files");
      const blob = await compressPhoto(file);
      const path = `${user.id}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await supabase.storage
        .from("member-photos")
        .upload(path, blob, { contentType: "image/webp", upsert: false });
      if (uploadError) throw new Error("Your photograph could not be uploaded.");
      setCore({ photo_path: path });
      setPhotoUrl(URL.createObjectURL(blob));
    } catch (uploadException) {
      setError(uploadException instanceof Error ? uploadException.message : "Photo upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function submit() {
    if (saving || uploading) return;
    setError("");
    if (!details.photo_path) {
      setError("Add a passport-style photograph.");
      goToStep(3);
      return;
    }
    if (!consent.terms || !consent.privacy) {
      setError("Accept the terms and privacy policy.");
      return;
    }
    if (consent.typed_name.trim().toLowerCase() !== details.full_name.trim().toLowerCase()) {
      setError("Declaration name must match your full name.");
      return;
    }
    if (signatureMode === "drawn" && !signatureDone) {
      setError("Please draw your signature before submitting.");
      return;
    }
    if (
      minor &&
      (!consent.guardian_consent ||
        consent.guardian_name.trim().length < 2 ||
        !phonePattern.test(consent.guardian_phone))
    ) {
      setError("Guardian name, phone and consent are required for members under 18.");
      return;
    }
    if (!signedIn) {
      setVerifyAction("submit");
      return;
    }
    setSaving(true);
    try {
      await saveOptional({
        data: {
          ...optional,
          country_of_residence: details.country_of_residence,
          residence_district: details.residence_district,
          residence_region: details.residence_region,
          chapter_id: details.chapter_id,
          phone,
        } as never,
      });
      await save({
        data: {
          details: { ...details, phone } as never,
          consent,
          submit: true,
        } as never,
      });
      setReferenceId(
        `DJ-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      );
      setSubmittedNow(true);
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (submitException) {
      setError(
        submitException instanceof Error
          ? submitException.message
          : "Registration could not be submitted.",
      );
    } finally {
      setSaving(false);
    }
  }

  const downloadJson = () => {
    const data = {
      referenceId: referenceId || formNo,
      formNo,
      formDate,
      declarationDate,
      details,
      optional,
      phone,
      consent,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${referenceId || formNo || "duah-jaabi-registration"}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    setSignatureDone(false);
  };

  const drawSignature = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const rect = canvas.getBoundingClientRect();
    context.beginPath();
    context.moveTo(event.clientX - rect.left, event.clientY - rect.top);
    context.lineWidth = 2;
    context.lineCap = "round";
    context.strokeStyle = "#007a33";
    const draw = (moveEvent: PointerEvent) => {
      context.lineTo(moveEvent.clientX - rect.left, moveEvent.clientY - rect.top);
      context.stroke();
      setSignatureDone(true);
    };
    const stop = () => {
      window.removeEventListener("pointermove", draw);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", draw);
    window.addEventListener("pointerup", stop);
  };

  if (submitted || submittedNow) {
    return (
      <div className="three-step-confirmation">
        <CheckCircle2 size={44} />
        <h2>{t("Registration submitted")}</h2>
        <p>{t("Your registration is pending chapter review.")}</p>
        {referenceId && (
          <p>
            <strong>{t("Reference ID")}:</strong> {referenceId}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="subtle-button" onClick={downloadJson}>
            {t("Download JSON")}
          </button>
          <button type="button" className="subtle-button" onClick={() => window.print()}>
            {t("Print / Save as PDF")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="three-step-form">
      <div className="registration-toolbar">
        {!import.meta.env.PROD && (
          <button type="button" className="subtle-button" onClick={loadTestData}>
            {t("Load test data")}
          </button>
        )}
        <button type="button" className="subtle-button" onClick={resetForm}>
          {t("Reset Form")}
        </button>
      </div>

      {current === 1 && (
        <>
          <h2>{t("Identity, contact & background")}</h2>
          <div className="fields-grid">
            <TextField id="form_no" label="Form No." value={formNo} onChange={setFormNo} />
            <TextField
              id="form_date"
              label="Form Date"
              type="date"
              value={formDate}
              onChange={setFormDate}
            />
            <TextField
              id="full_name"
              label="Full Name"
              required
              optional={false}
              value={details.full_name}
              onChange={(value) => setCore({ full_name: value })}
            />
            <TextField
              id="other_names"
              label="Other Names / Nickname"
              value={optional.other_names}
              onChange={(value) => setOpt({ other_names: value })}
            />
            <TextField
              id="date_of_birth"
              label="Date of Birth"
              type="date"
              value={details.date_of_birth}
              onChange={(value) => setCore({ date_of_birth: value })}
            />
            <TextField
              id="age_readonly"
              label="Age"
              value={
                ageFromDob(details.date_of_birth) ? String(ageFromDob(details.date_of_birth)) : ""
              }
              readOnly
              onChange={() => undefined}
            />
          </div>
          <RadioGroup
            legend="Sex"
            name="sex"
            required
            value={details.sex}
            options={["Male", "Female"]}
            onChange={(value) => setCore({ sex: value as CoreFields["sex"] })}
          />
          <RadioGroup
            legend="Membership Category"
            name="category"
            required
            value={details.category}
            options={["Ordinary", "Youth", "Women", "Elder"]}
            onChange={(value) => setCore({ category: value as CoreFields["category"] })}
          />
          <div className="fields-grid">
            <TextField
              id="birth_town"
              label="Place of Birth: Town/Village"
              value={optional.birth_town}
              onChange={(value) => setOpt({ birth_town: value })}
            />
            <TextField
              id="birth_district"
              label="Place of Birth: District"
              value={optional.birth_district}
              onChange={(value) => setOpt({ birth_district: value })}
            />
            <TextField
              id="birth_region"
              label="Place of Birth: Region"
              value={optional.birth_region}
              onChange={(value) => setOpt({ birth_region: value })}
            />
            <TextField
              id="birth_country"
              label="Place of Birth: Country"
              value={optional.birth_country}
              onChange={(value) => setOpt({ birth_country: value })}
            />
            <TextField
              id="nationality"
              label="Nationality"
              value={optional.nationality}
              onChange={(value) => setOpt({ nationality: value })}
            />
            <TextField
              id="tribe_clan"
              label="Tribe / Clan"
              value={optional.tribe_clan}
              onChange={(value) => setOpt({ tribe_clan: value })}
            />
          </div>
          <RadioGroup
            legend="Marital Status"
            name="marital_status"
            value={optional.marital_status}
            options={MARITAL_OPTIONS}
            onChange={(value) => setOpt({ marital_status: value })}
          />
          {optional.marital_status === "Married" && (
            <TextField
              id="spouse_name"
              label="Name of Spouse"
              value={optional.spouse_name}
              onChange={(value) => setOpt({ spouse_name: value })}
            />
          )}
          <TextField
            id="children_count"
            label="Number of Children"
            type="number"
            value={optional.children_count}
            onChange={(value) => setOpt({ children_count: value })}
          />
          <Suspense fallback={<p>{t("Loading countries…")}</p>}>
            <CountryResidenceField
              value={details.country_of_residence}
              onChange={(value) => setCore({ country_of_residence: value })}
            />
          </Suspense>
          {isSierraLeone ? (
            <SelectField
              id="chapter_id"
              label="District / Chapter"
              required
              value={details.chapter_id}
              options={districtOptions.map((chapter) => ({
                value: chapter.id,
                label: chapter.name,
              }))}
              placeholder="Choose your district chapter"
              onChange={(value) => setCore({ chapter_id: value })}
            />
          ) : details.country_of_residence ? (
            <TextField
              id="international_chapter"
              label="Chapter"
              value={internationalChapter?.name ?? ""}
              readOnly
              onChange={() => undefined}
            />
          ) : null}
          <div className="fields-grid">
            <TextField
              id="residence_district"
              label="Residential District"
              value={details.residence_district}
              onChange={(value) => setCore({ residence_district: value })}
            />
            <TextField
              id="residence_region"
              label="Residential Region"
              value={details.residence_region}
              onChange={(value) => setCore({ residence_region: value })}
            />
            <TextField
              id="address_line"
              label="Residential Address"
              value={optional.address_line}
              onChange={(value) => setOpt({ address_line: value })}
            />
            <TextField
              id="area_zone"
              label="Current Residential Area / Zone"
              value={details.area_zone}
              onChange={(value) => setCore({ area_zone: value })}
            />
          </div>
          <Suspense fallback={<p>{t("Loading phone codes…")}</p>}>
            <PhoneCountryField id="phone-main" value={phone} onChange={setPhone} />
          </Suspense>
          <div className="fields-grid">
            <TextField
              id="alt_phone"
              label="Alternative Phone"
              type="tel"
              value={optional.alt_phone}
              onChange={(value) => setOpt({ alt_phone: value })}
            />
            <TextField
              id="email"
              label="Email Address"
              type="email"
              value={optional.email}
              onChange={(value) => setOpt({ email: value })}
            />
          </div>
          <RadioGroup
            legend="Education"
            name="education_level"
            value={optional.education_level}
            options={EDUCATION_OPTIONS}
            onChange={(value) => setOpt({ education_level: value })}
          />
          <div className="fields-grid">
            <TextField
              id="occupation"
              label="Current Occupation"
              value={optional.occupation}
              onChange={(value) => setOpt({ occupation: value })}
            />
            <TextField
              id="workplace"
              label="Place of Work / Business Name"
              value={optional.workplace}
              onChange={(value) => setOpt({ workplace: value })}
            />
            <TextField
              id="work_address"
              label="Work Address"
              value={optional.work_address}
              onChange={(value) => setOpt({ work_address: value })}
            />
            <TextField
              id="skills"
              label="Skills / Profession / Talent"
              value={optional.skills}
              onChange={(value) => setOpt({ skills: value })}
            />
          </div>
        </>
      )}

      {current === 2 && (
        <>
          <h2>{t("Family, next of kin & membership fit")}</h2>
          <h3 className="wizard-group-title">{t("Family Information")}</h3>
          <div className="fields-grid">
            <TextField
              id="father_name"
              label="Father's Full Name"
              value={optional.father_name}
              onChange={(value) => setOpt({ father_name: value })}
            />
            <TextField
              id="father_origin"
              label="Father's Place of Origin"
              value={optional.father_origin}
              onChange={(value) => setOpt({ father_origin: value })}
            />
            <RadioGroup
              legend="Father status"
              name="father_status"
              value={optional.father_status}
              options={["Alive", "Deceased"]}
              onChange={(value) => setOpt({ father_status: value })}
            />
            <TextField
              id="mother_name"
              label="Mother's Full Name"
              value={optional.mother_name}
              onChange={(value) => setOpt({ mother_name: value })}
            />
            <TextField
              id="mother_origin"
              label="Mother's Place of Origin"
              value={optional.mother_origin}
              onChange={(value) => setOpt({ mother_origin: value })}
            />
            <RadioGroup
              legend="Mother status"
              name="mother_status"
              value={optional.mother_status}
              options={["Alive", "Deceased"]}
              onChange={(value) => setOpt({ mother_status: value })}
            />
          </div>
          <h3 className="wizard-group-title">{t("Next of Kin")}</h3>
          <div className="fields-grid">
            <TextField
              id="kin_name"
              label="Full Name"
              value={optional.next_of_kin_name}
              onChange={(value) => setOpt({ next_of_kin_name: value })}
            />
            <TextField
              id="kin_relationship"
              label="Relationship"
              value={optional.next_of_kin_relationship}
              onChange={(value) => setOpt({ next_of_kin_relationship: value })}
            />
            <TextField
              id="kin_phone"
              label="Phone"
              type="tel"
              value={optional.next_of_kin_phone}
              onChange={(value) => setOpt({ next_of_kin_phone: value })}
            />
            <TextField
              id="kin_address"
              label="Address"
              value={optional.next_of_kin_address}
              onChange={(value) => setOpt({ next_of_kin_address: value })}
            />
          </div>
          <button
            type="button"
            className="subtle-button"
            onClick={() => setOpt({ next_of_kin_address: optional.address_line })}
          >
            {t("Copy from Residential Address")}
          </button>
          <h3 className="wizard-group-title">{t("Membership fit")}</h3>
          <TextField
            id="position_held"
            label="Position Held (if any)"
            value={optional.position_held}
            onChange={(value) => setOpt({ position_held: value })}
          />
          <RadioGroup
            legend="Member of another Fula organisation before?"
            name="prior_fula_org"
            value={optional.prior_fula_org}
            options={["Yes", "No"]}
            onChange={(value) => setOpt({ prior_fula_org: value })}
          />
          {optional.prior_fula_org === "Yes" && (
            <TextField
              id="prior_fula_org_name"
              label="Previous Fula Organisation Name"
              value={optional.prior_fula_org_name}
              onChange={(value) => setOpt({ prior_fula_org_name: value })}
            />
          )}
          <RadioGroup
            legend="How did you hear about Dua Jaabi?"
            name="heard_via"
            value={optional.heard_via}
            options={["Friend", "Family", "Social Media", "Community Leader", "Other"]}
            onChange={(value) => setOpt({ heard_via: value })}
          />
          {optional.heard_via === "Other" && (
            <TextField
              id="heard_via_other"
              label="Other: How did you hear?"
              value={optional.heard_via_other}
              onChange={(value) => setOpt({ heard_via_other: value })}
            />
          )}
          <CheckboxGroup
            legend="Areas you wish to serve in"
            options={SERVE_AREA_OPTIONS}
            values={multiValue(optional.serve_areas, optional.serve_areas_other)}
            onChange={(values) =>
              setOpt({
                serve_areas: values.filter((value) => value !== "Other").join(","),
                serve_areas_other: values.includes("Other") ? "Other" : "",
              })
            }
            otherText={optional.serve_areas_other}
            onOtherText={(value) => setOpt({ serve_areas_other: value })}
          />
          <CheckboxGroup
            legend="Languages spoken"
            options={LANGUAGE_OPTIONS}
            values={multiValue(optional.languages, optional.languages_other)}
            onChange={(values) =>
              setOpt({
                languages: values.filter((value) => value !== "Other").join(","),
                languages_other: values.includes("Other") ? "Other" : "",
              })
            }
            otherText={optional.languages_other}
            onOtherText={(value) => setOpt({ languages_other: value })}
          />
          <RadioGroup
            legend="Can you read/write Fulfulde?"
            name="reads_fulfulde"
            value={optional.reads_fulfulde}
            options={["Yes", "No"]}
            onChange={(value) => setOpt({ reads_fulfulde: value })}
          />
          <TextField
            id="branch_chapter_code"
            label="Branch / Chapter Code"
            value={details.area_zone}
            onChange={(value) => setCore({ area_zone: value })}
            hint="Optional code if different from your residential area / zone."
          />
        </>
      )}

      {current === 3 && (
        <>
          <h2>{t("Review, declaration & submit")}</h2>
          <div className="registration-review-grid">
            <section className="registration-review-card">
              <div className="registration-review-heading">
                <h3>{t("Identity & contact")}</h3>
                <button type="button" className="text-button" onClick={() => goToStep(1)}>
                  {t("Edit")}
                </button>
              </div>
              <dl>
                <div>
                  <dt>{t("Full Name")}</dt>
                  <dd>{details.full_name || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Phone")}</dt>
                  <dd>{phone || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Age")}</dt>
                  <dd>{ageFromDob(details.date_of_birth) || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Residential Area / Zone")}</dt>
                  <dd>{details.area_zone || "—"}</dd>
                </div>
              </dl>
            </section>
            <section className="registration-review-card">
              <div className="registration-review-heading">
                <h3>{t("Family & membership")}</h3>
                <button type="button" className="text-button" onClick={() => goToStep(2)}>
                  {t("Edit")}
                </button>
              </div>
              <dl>
                <div>
                  <dt>{t("Next of Kin")}</dt>
                  <dd>{optional.next_of_kin_name || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Position Held")}</dt>
                  <dd>{optional.position_held || "—"}</dd>
                </div>
              </dl>
            </section>
          </div>
          <label className="field">
            {t("Passport-size photograph (required)")}
            {photoUrl && <img className="photo-thumb" src={photoUrl} alt="Your photograph" />}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={(event) =>
                event.target.files?.[0] && void uploadPhoto(event.target.files[0])
              }
            />
          </label>
          <div className="declaration">{t(declaration)}</div>
          <label className="check-field">
            <input
              type="checkbox"
              checked={consent.terms}
              onChange={(event) =>
                setConsent((value) => ({ ...value, terms: event.target.checked }))
              }
            />
            <span>
              {t("I agree to the")} <Link to="/terms">{t("terms of membership")}</Link>.
            </span>
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={consent.privacy}
              onChange={(event) =>
                setConsent((value) => ({ ...value, privacy: event.target.checked }))
              }
            />
            <span>
              {t("I have read and accept the")} <Link to="/privacy">{t("privacy policy")}</Link>.
            </span>
          </label>
          <div className="signature-toolbar">
            <label>
              <input
                type="radio"
                checked={signatureMode === "typed"}
                onChange={() => setSignatureMode("typed")}
              />
              {t("Typed acknowledgement")}
            </label>
            <label>
              <input
                type="radio"
                checked={signatureMode === "drawn"}
                onChange={() => setSignatureMode("drawn")}
              />
              {t("Draw signature")}
            </label>
          </div>
          {signatureMode === "typed" ? (
            <TextField
              id="declaration_name"
              label="Declaration Name"
              value={consent.typed_name}
              onChange={(value) =>
                setConsent((currentValue) => ({ ...currentValue, typed_name: value }))
              }
            />
          ) : (
            <div className="signature-pad">
              <canvas
                ref={canvasRef}
                width={640}
                height={180}
                aria-label={t("Signature pad")}
                onPointerDown={drawSignature}
              />
              <button type="button" className="subtle-button" onClick={clearSignature}>
                {t("Clear signature")}
              </button>
            </div>
          )}
          <div className="fields-grid">
            <TextField
              id="declaration_date"
              label="Declaration Date"
              type="date"
              value={declarationDate}
              onChange={setDeclarationDate}
            />
            <TextField
              id="review_form_date"
              label="Form Date"
              type="date"
              value={formDate}
              onChange={setFormDate}
            />
          </div>
          {minor && (
            <div className="guardian-fields">
              <div className="notice">
                {t("Guardian consent is required because you are under 18.")}
              </div>
              <TextField
                id="guardian_name"
                label="Guardian full name"
                value={consent.guardian_name}
                onChange={(value) =>
                  setConsent((currentValue) => ({ ...currentValue, guardian_name: value }))
                }
              />
              <TextField
                id="guardian_phone"
                label="Guardian phone number"
                type="tel"
                value={consent.guardian_phone}
                onChange={(value) =>
                  setConsent((currentValue) => ({ ...currentValue, guardian_phone: value }))
                }
              />
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={consent.guardian_consent}
                  onChange={(event) =>
                    setConsent((currentValue) => ({
                      ...currentValue,
                      guardian_consent: event.target.checked,
                    }))
                  }
                />
                {t("My guardian consents to this membership.")}
              </label>
            </div>
          )}
          <details className="official-use">
            <summary>{t("Official Use Only")}</summary>
            <label className="check-field">
              <input
                type="checkbox"
                checked={officialMode}
                onChange={(event) => setOfficialMode(event.target.checked)}
              />
              {t("Official Use Mode")}
            </label>
            {officialMode && (
              <p>{t("Applicant-facing registration does not collect official-use fields.")}</p>
            )}
          </details>
        </>
      )}

      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {chaptersQuery.error && (
        <div className="notice" role="status">
          {t("We couldn't load the chapters. Please try again.")}
        </div>
      )}
      <div className="form-actions wizard-actions">
        {current > 1 ? (
          <button type="button" className="subtle-button" onClick={() => goToStep(current - 1)}>
            {t("Back")}
          </button>
        ) : (
          <Link to="/" className="subtle-button">
            {t("Return home")}
          </Link>
        )}
        <div className="wizard-actions-right">
          {current === 1 && (
            <button
              type="button"
              className="button"
              disabled={saving}
              onClick={() =>
                void (async () => {
                  const problem = validateStepOne();
                  if (problem) {
                    setError(problem);
                    return;
                  }
                  setError("");
                  if (signedIn) {
                    await persistDraft().catch(() => undefined);
                  }
                  goToStep(2);
                })()
              }
            >
              {t("Continue")}
              <ArrowRight size={16} />
            </button>
          )}
          {current === 2 && (
            <button
              type="button"
              className="button"
              disabled={saving}
              onClick={() => nextStep(3, validateStepTwo)}
            >
              {t("Review")}
              <ArrowRight size={16} />
            </button>
          )}
          {current === 3 && (
            <>
              <button type="button" className="subtle-button" onClick={downloadJson}>
                {t("Download JSON")}
              </button>
              <button
                type="button"
                className="button"
                disabled={saving || uploading || (signatureMode === "drawn" && !signatureDone)}
                onClick={() => void submit()}
              >
                {t(saving ? "Submitting…" : "Submit registration")}
                <ArrowRight size={16} />
              </button>
            </>
          )}
        </div>
      </div>
      {verifyAction && (
        <div
          className="notice"
          role="region"
          aria-label={t("Verify your email to save your registration.")}
        >
          <h3>{t("Verify your email to save your registration.")}</h3>
          <Suspense fallback={<p>{t("Loading…")}</p>}>
            <PhoneFields
              global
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
      )}
    </div>
  );
}
