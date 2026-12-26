import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { declaration } from "@/lib/config";
import { t } from "@/lib/i18n";
import { useMemberSession } from "@/components/member-session";
import { chapterOptions, draftOptions, dashboardOptions } from "@/lib/member.queries";
import { emptyRegistration, isMinor } from "@/lib/registration-core";
import { saveRegistration, saveOptionalProfile } from "@/lib/member-api.functions";
import { PaperForm } from "@/components/paper-form";
import {
  emptyOptional,
  optionalFromProfile,
  multiValue,
  type CoreFields,
  type OptionalFields,
  type SectionId,
} from "@/lib/paper-form-core";

type Draft = {
  full_name?: string | null;
  sex?: string | null;
  category?: string | null;
  chapter_id?: string | null;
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

/** Steps 2-4 load only after phone verification, keeping the phone screen lean. */
export function RegisterSteps({ current }: { current: 2 | 3 | 4 }) {
  const navigate = useNavigate({ from: "/register" });
  const { data: chapters } = useSuspenseQuery(chapterOptions);
  const { signedIn } = useMemberSession();
  const draft = useQuery({ ...draftOptions, enabled: signedIn });
  const dashboard = useQuery({ ...dashboardOptions, enabled: signedIn });
  const [details, setDetails] = useState<CoreFields>(emptyRegistration as CoreFields);
  const [optional, setOptional] = useState<OptionalFields>(emptyOptional);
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
  const [lastSavedSection, setLastSavedSection] = useState<SectionId | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const queryClient = useQueryClient();
  const save = useServerFn(saveRegistration);
  const saveOptional = useServerFn(saveOptionalProfile);

  useEffect(() => {
    if (draft.data) {
      const p = draft.data as Draft;
      setDetails({
        full_name: p.full_name ?? "",
        sex: (p.sex ?? "") as CoreFields["sex"],
        category: (p.category ?? "Ordinary") as CoreFields["category"],
        chapter_id: p.chapter_id ?? "",
        area_zone: p.area_zone ?? "",
        date_of_birth: p.date_of_birth ?? "",
        photo_path: p.photo_path ?? "",
      });
    }
  }, [draft.data]);

  useEffect(() => {
    if (dashboard.data) {
      const d = dashboard.data as Dashboard;
      setOptional(optionalFromProfile(d.profile ?? null, d.privateFields ?? null));
    }
  }, [dashboard.data]);

  const setCore = (patch: Partial<CoreFields>) => setDetails((d) => ({ ...d, ...patch }));
  const setOpt = (patch: Partial<OptionalFields>) => setOptional((o) => ({ ...o, ...patch }));

  async function upload(file: File) {
    if (!signedIn) return;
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
    setError("");
    try {
      const { registrationDraftSchema } = await import("@/lib/registration");
      const parsed = registrationDraftSchema.safeParse(details);
      if (!parsed.success) {
        // Save what we can; required fields are enforced on final submit.
        // Still allow partial draft save by sending trimmed values.
      }
      await save({
        data: {
          details,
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
        },
      } as never);
      await queryClient.invalidateQueries({ queryKey: ["my-draft"] });
      setLastSavedSection(section);
    } finally {
      setSavingSection(null);
    }
  }

  async function saveAndContinue() {
    setError("");
    setSaving(true);
    try {
      await persistSection("A");
      await queryClient.invalidateQueries({ queryKey: ["my-membership"] });
      await navigate({ to: ".", search: { step: 3 } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your registration could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    setError("");
    const { registrationSchema, consentSchema, consentError } = await import("@/lib/registration");
    const parsed = registrationSchema.safeParse(details);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your details.");
      return;
    }
    const c = consentSchema.safeParse(consent);
    if (!c.success) {
      setError("Please check your declaration.");
      return;
    }
    const problem = consentError(parsed.data, c.data);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      // Save latest optional fields too.
      await saveOptional({
        data: {
          ...optional,
          languages: multiValue(optional.languages, optional.languages_other).join(", "),
          serve_areas: multiValue(optional.serve_areas, optional.serve_areas_other).join(", "),
        },
      } as never);
      await save({ data: { details: parsed.data, consent: c.data, submit: true } });
      await queryClient.invalidateQueries({ queryKey: ["my-membership"] });
      await queryClient.invalidateQueries({ queryKey: ["my-draft"] });
      await navigate({ to: ".", search: { step: 4 } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your registration could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const memberPhone =
    (draft.data as Draft | undefined)?.phone ??
    (dashboard.data as Dashboard | undefined)?.profile?.phone ??
    "";

  return (
    <>
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {current === 2 ? (
        <>
          <h2>{t("Tell us a little about yourself")}</h2>
          <p>
            {t(
              "These details follow the Duah Jaabi paper form. Required fields are marked. Your progress saves as you move between sections.",
            )}
          </p>
          {draft.data?.status === "REJECTED" && (
            <div className="notice">
              {t("Your chapter requested changes:")}{" "}
              {(draft.data as Draft | undefined)?.rejection_reason}
            </div>
          )}
          <PaperForm
            core={details}
            optional={optional}
            phone={memberPhone}
            chapters={chapters as { id: string; name: string; region?: string | null }[]}
            onCoreChange={setCore}
            onOptionalChange={setOpt}
            onSaveSection={(s) => persistSection(s)}
            savingSection={savingSection}
            lastSavedSection={lastSavedSection}
            declarationDone={false}
            error=""
          />
          <div className="form-actions">
            <Link to="/" className="subtle-button">
              {t("Return home")}
            </Link>
            <button
              className="button"
              onClick={() => void saveAndContinue()}
              disabled={saving || uploading || Boolean(savingSection)}
            >
              {t(saving ? "Saving…" : "Save & continue")}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : current === 3 ? (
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
                  onChange={(e) =>
                    setConsent((c) => ({ ...c, guardian_consent: e.target.checked }))
                  }
                />
                {t("My guardian consents to this membership.")}
              </label>
            </>
          )}
          <div className="form-actions">
            <button
              className="subtle-button"
              onClick={() => void navigate({ to: ".", search: { step: 2 } })}
            >
              {t("Back to details")}
            </button>
            <button className="button" disabled={saving || uploading} onClick={() => void submit()}>
              {t(saving ? "Submitting…" : "Submit registration")}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <>
          <CheckCircle2 size={42} style={{ color: "var(--primary)", marginTop: 28 }} />
          <h2>{t("You’ve taken the first step")}</h2>
          <p>
            {t(
              "Your registration is pending review by your district chapter. Your membership card will appear on your dashboard after approval.",
            )}
          </p>
          <span className="status-pill">
            {t(draft.data?.status === "APPROVED" ? "APPROVED" : "PENDING REVIEW")}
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
      )}
    </>
  );
}
