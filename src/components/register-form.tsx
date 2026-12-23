import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { declaration } from "@/lib/config";
import { t } from "@/lib/i18n";
import { FormSelect } from "@/components/form-select";
import { useMemberSession } from "@/components/member-session";
import { chapterOptions, draftOptions } from "@/lib/member.queries";
import { emptyRegistration, isMinor } from "@/lib/registration-core";
import { saveRegistration } from "@/lib/member-api.functions";

/** Steps 2-4 load only after phone verification, keeping the phone screen lean. */
export function RegisterSteps({ current }: { current: 2 | 3 | 4 }) {
  const navigate = useNavigate({ from: "/register" });
  const { data: chapters } = useSuspenseQuery(chapterOptions);
  const { signedIn } = useMemberSession();
  const draft = useQuery({ ...draftOptions, enabled: signedIn });
  const [details, setDetails] = useState(emptyRegistration);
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
  const [photoUrl, setPhotoUrl] = useState("");
  const queryClient = useQueryClient();
  const save = useServerFn(saveRegistration);

  useEffect(() => {
    if (draft.data) {
      const p = draft.data;
      setDetails({
        full_name: p.full_name,
        sex: p.sex ?? "",
        category: p.category,
        chapter_id: p.chapter_id ?? "",
        area_zone: p.area_zone ?? "",
        date_of_birth: p.date_of_birth ?? "",
        photo_path: p.photo_path ?? "",
      });
    }
  }, [draft.data]);

  const set = (key: keyof typeof details, value: string) =>
    setDetails((d) => ({ ...d, [key]: value }));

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
      set("photo_path", path);
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(URL.createObjectURL(blob));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Photo upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function next(submit: boolean) {
    setError("");
    const { registrationSchema, consentSchema, consentError } = await import("@/lib/registration");
    const parsed = registrationSchema.safeParse(details);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your details.");
      return;
    }
    const c = consentSchema.safeParse({
      ...consent,
      typed_name: submit ? consent.typed_name : "Draft signature",
    });
    if (!c.success) {
      setError("Please check your declaration.");
      return;
    }
    if (submit) {
      const problem = consentError(parsed.data, c.data);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setSaving(true);
    try {
      await save({ data: { details: parsed.data, consent: c.data, submit } });
      await queryClient.invalidateQueries({ queryKey: ["my-membership"] });
      await queryClient.invalidateQueries({ queryKey: ["my-draft"] });
      await navigate({ to: ".", search: { step: submit ? 4 : 3 } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your registration could not be saved.");
    } finally {
      setSaving(false);
    }
  }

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
              "These essential details help your chapter welcome you. Your progress is saved when you continue.",
            )}
          </p>
          {draft.data?.status === "REJECTED" && (
            <div className="notice">
              {t("Your chapter requested changes:")} {draft.data.rejection_reason}
            </div>
          )}
          <label className="field">
            {t("Full name")}
            <input
              value={details.full_name}
              maxLength={150}
              onChange={(e) => set("full_name", e.target.value)}
              autoComplete="name"
              required
            />
          </label>
          <div className="fields-grid">
            <FormSelect
              label="Sex"
              value={details.sex}
              onChange={(v) => set("sex", v)}
              options={["Male", "Female"].map((x) => ({ value: x, label: x }))}
            />
            <FormSelect
              label="Membership category"
              value={details.category}
              onChange={(v) => set("category", v)}
              options={["Ordinary", "Youth", "Women", "Elder"].map((x) => ({ value: x, label: x }))}
            />
          </div>
          <FormSelect
            label="District chapter"
            value={details.chapter_id}
            onChange={(v) => set("chapter_id", v)}
            options={chapters.map((x) => ({ value: x.id, label: x.name }))}
            placeholder="Choose your district"
          />
          <label className="field">
            {t("Area / zone (optional)")}
            <input
              value={details.area_zone}
              maxLength={150}
              onChange={(e) => set("area_zone", e.target.value)}
            />
          </label>
          <label className="field">
            {t("Date of birth (optional)")}
            <input
              type="date"
              value={details.date_of_birth}
              onChange={(e) => set("date_of_birth", e.target.value)}
            />
            <small>
              {t(
                "If you are under 18, provide your date of birth so we can collect guardian consent.",
              )}
            </small>
          </label>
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
            {error && !uploading ? <small>{t("Your other details stay saved as a draft when you use Save & continue.")}</small> : null}
          </label>
          <div className="form-actions">
            <Link to="/" className="subtle-button">
              {t("Return home")}
            </Link>
            <button
              className="button"
              onClick={() => void next(false)}
              disabled={saving || uploading}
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
              "Please read the declaration and confirm your choices. Nothing is selected for you.",
            )}
          </p>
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
            <button className="button" disabled={saving} onClick={() => void next(true)}>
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
