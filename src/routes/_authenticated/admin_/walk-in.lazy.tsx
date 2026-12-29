import { createLazyFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { t } from "@/lib/i18n";
import { adminOptions } from "@/lib/member.queries";
import { registerWalkIn } from "@/lib/member-api.functions";
import { PageError, PageNotFound } from "@/components/route-feedback";
import { isMinor, normalizePhone } from "@/lib/registration-core";

export const Route = createLazyFileRoute("/_authenticated/admin_/walk-in")({
  component: WalkInEnrollment,
  errorComponent: PageError,
  notFoundComponent: PageNotFound
});

async function fileToDataUrl(file: File) {
  const { compressPhoto } = await import("@/lib/files");
  const blob = await compressPhoto(file);
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read photo."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

function WalkInEnrollment() {
  const admin = useQuery(adminOptions(0));
  const queryClient = useQueryClient();
  const submitWalkIn = useServerFn(registerWalkIn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [memberPhoto, setMemberPhoto] = useState("");
  const [paperPhoto, setPaperPhoto] = useState("");
  const [form, setForm] = useState({
    phone: "",
    email: "",
    full_name: "",
    sex: "",
    category: "Ordinary",
    chapter_id: "",
    area_zone: "",
    date_of_birth: "",
    form_date: "",
    paper_form_no: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_consent: false,
  });

  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  if (admin.isLoading)
    return (
      <main className="page-main" aria-label="Loading">
        <div className="skeleton" />
      </main>
    );
  if (admin.isError)
    return (
      <main className="auth-state">
        <h1>{t("Administration could not be loaded")}</h1>
        <button className="button" onClick={() => void admin.refetch()}>
          {t("Try again")}
        </button>
      </main>
    );
  if (!admin.data?.authorized)
    return (
      <main className="auth-state">
        <h1>{t("Not available")}</h1>
        <p>{t("This area is for chapter administrators only.")}</p>
      </main>
    );
  if (admin.data.needsMfa)
    return (
      <main className="auth-state">
        <h1>{t("Second factor required")}</h1>
        <p>{t("Confirm your second factor on the administration page first.")}</p>
        <Link to="/admin" className="button">
          {t("Administration")}
        </Link>
      </main>
    );

  async function onPhoto(file: File, kind: "member" | "paper") {
    setBusy(true);
    setMessage("");
    try {
      const dataUrl = await fileToDataUrl(file);
      if (kind === "member") setMemberPhoto(dataUrl);
      else setPaperPhoto(dataUrl);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("Photo could not be processed."));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    const phone = normalizePhone(form.phone);
    if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) { setMessage(t("Enter a valid phone number.")); return; }
    if (form.full_name.trim().length < 2 || !form.sex || !form.chapter_id || !form.paper_form_no.trim()) {
      setMessage(t("Please complete the required details."));
      return;
    }
    if (!memberPhoto || !paperPhoto) { setMessage(t("Member photo and signed paper form photo are required.")); return; }
    if (isMinor(form.date_of_birth) && (form.guardian_name.trim().length < 2 || !/^\+[1-9][0-9]{7,14}$/.test(normalizePhone(form.guardian_phone)) || !form.guardian_consent)) {
      setMessage(t("Guardian name, phone and consent are required for members under 18."));
      return;
    }

    setBusy(true);
    try {
      const res = await submitWalkIn({ data: {
        ...form,
        phone,
        area_zone: form.area_zone.trim(),
        paper_form_no: form.paper_form_no.trim(),
        guardian_phone: form.guardian_phone ? normalizePhone(form.guardian_phone) : "",
        member_photo_base64: memberPhoto,
        paper_form_photo_base64: paperPhoto,
      } });
      setTempPassword(res.temporaryPassword ?? "");
      setMessage(t("Paper form submitted for review."));
      setForm({ phone: "", email: "", full_name: "", sex: "", category: "Ordinary", chapter_id: "", area_zone: "", date_of_birth: "", form_date: "", paper_form_no: "", guardian_name: "", guardian_phone: "", guardian_consent: false });
      setMemberPhoto("");
      setPaperPhoto("");
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("Action failed."));
    } finally {
      setBusy(false);
    }
  }

  const minor = isMinor(form.date_of_birth);

  return (
    <main className="page-main">
      <span className="eyebrow">{t("ADMINISTRATION")}</span>
      <h1>{t("Walk-in paper-form enrollment")}</h1>
      <p>{t("Record a member who submitted a signed paper form. This creates their account and saves the paper record. For members without email, a temporary password will be shown once.")}</p>
      {message && <p className="notice" role="status">{message}</p>}
      {tempPassword && (
        <div className="notice" role="status">
          <p><strong>{t("Temporary password (show this once to the member):")}</strong></p>
          <p><code style={{fontSize:18}}>{tempPassword}</code></p>
          <p>{t("The member must change it after signing in. This password is not stored in plain text and will not be shown again.")}</p>
        </div>
      )}
      <form className="panel" onSubmit={(e) => void submit(e)}>
        <label className="field">{t("Phone number")}<input required value={form.phone} onChange={(e) => set("phone", e.target.value)} maxLength={20} placeholder="+232..." /></label>
        <label className="field">{t("Email address (optional)")}<input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} maxLength={254} placeholder="name@example.com" /><small>{t("If the member has no email, leave this blank. A temporary password will be shown for phone sign-in.")}</small></label>
        <label className="field">{t("Full name")}<input required value={form.full_name} onChange={(e) => set("full_name", e.target.value)} maxLength={150} /></label>
        <label className="field">{t("Sex")}
          <select required value={form.sex} onChange={(e) => set("sex", e.target.value)} className="form-select">
            <option value="">{t("Choose an option")}</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </label>
        <label className="field">{t("Membership category")}
          <select value={form.category} onChange={(e) => set("category", e.target.value)} className="form-select">
            {["Ordinary","Youth","Women","Elder"].map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label className="field">{t("District chapter")}
          <select required value={form.chapter_id} onChange={(e) => set("chapter_id", e.target.value)} className="form-select">
            <option value="">{t("Choose an option")}</option>
            {admin.data.chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="field">{t("Area / zone (optional)")}<input value={form.area_zone} onChange={(e) => set("area_zone", e.target.value)} maxLength={150} /></label>
        <label className="field">{t("Date of birth (optional)")}<input type="date" value={form.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} /></label>
        <label className="field">{t("Paper form date")}<input type="date" value={form.form_date} onChange={(e) => set("form_date", e.target.value)} /></label>
        <label className="field">{t("Paper form number")}<input required value={form.paper_form_no} onChange={(e) => set("paper_form_no", e.target.value)} maxLength={100} /></label>
        {minor && (
          <>
            <h2>{t("Guardian consent (under 18)")}</h2>
            <label className="field">{t("Guardian name")}<input value={form.guardian_name} onChange={(e) => set("guardian_name", e.target.value)} maxLength={150} /></label>
            <label className="field">{t("Guardian phone")}<input value={form.guardian_phone} onChange={(e) => set("guardian_phone", e.target.value)} maxLength={20} placeholder="+232..." /></label>
            <label className="check-field"><input type="checkbox" checked={form.guardian_consent} onChange={(e) => set("guardian_consent", e.target.checked)} /><span>{t("Guardian consent was given on the paper form.")}</span></label>
          </>
        )}
        <label className="field">{t("Passport-style photograph (required)")}
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onPhoto(f, "member"); }} />
          <small>{memberPhoto ? t("Photograph ready.") : t("Required. We compress it before upload.")}</small>
        </label>
        <label className="field">{t("Signed paper form photo (required)")}
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onPhoto(f, "paper"); }} />
          <small>{paperPhoto ? t("Paper form photo ready.") : t("Required. Upload a clear photo of the signed form.")}</small>
        </label>
        <div className="card-actions">
          <button className="button" type="submit" disabled={busy}>{t(busy ? "Saving..." : "Submit paper form")}</button>
          <Link to="/admin" className="subtle-button">{t("Back to administration")}</Link>
        </div>
      </form>
    </main>
  );
}
