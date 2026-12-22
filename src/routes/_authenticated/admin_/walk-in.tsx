import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { adminOptions } from "@/lib/member.queries";
import { features } from "@/lib/feature-flags";
import { supabase } from "@/integrations/supabase/client";
import { PageError, PageNotFound } from "@/components/route-feedback";

export const Route = createFileRoute("/_authenticated/admin_/walk-in")({
  head: () => ({
    ...pageHead("Walk-in enrollment", "Record a paper membership form."),
    meta: [{ name: "robots", content: "noindex" }],
  }),
  component: WalkInEnrollment,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

function WalkInEnrollment() {
  const admin = useQuery(adminOptions(0));
  const queryClient = useQueryClient();
  const [memberId, setMemberId] = useState("");
  const [paperFormNo, setPaperFormNo] = useState("");
  const [fullName, setFullName] = useState("");
  const [sex, setSex] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [areaZone, setAreaZone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [photoPath, setPhotoPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!features.walkInEnrollment)
    return (
      <main className="auth-state">
        <h1>{t("Not available")}</h1>
        <p>{t("This feature is not enabled yet.")}</p>
        <Link to="/" className="button">
          {t("Go home")}
        </Link>
      </main>
    );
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

  async function upload(file: File) {
    setBusy(true);
    setMessage("");
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error(t("Please verify your phone number again."));
      const { compressPhoto } = await import("@/lib/files");
      const blob = await compressPhoto(file);
      const path = `${user.id}/paper/${crypto.randomUUID()}.webp`;
      const { error } = await supabase.storage
        .from("member-photos")
        .upload(path, blob, { contentType: "image/webp" });
      if (error) throw new Error(t("Your photograph could not be uploaded. Please try again."));
      setPhotoPath(path);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("Action failed."));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    if (
      !memberId.trim() ||
      !paperFormNo.trim() ||
      fullName.trim().length < 2 ||
      !sex ||
      !chapterId ||
      !areaZone.trim()
    ) {
      setMessage(t("Please complete the required details."));
      return;
    }
    setBusy(true);
    try {
      const { error } = await (
        supabase as unknown as {
          rpc: (
            fn: string,
            params: Record<string, unknown>,
          ) => Promise<{ error: { message: string } | null }>;
        }
      ).rpc("register_walk_in", {
        member_id: memberId.trim(),
        payload: {
          full_name: fullName.trim(),
          sex,
          chapter_id: chapterId,
          area_zone: areaZone.trim(),
          date_of_birth: dateOfBirth || null,
          paper_form_no: paperFormNo.trim(),
          paper_photo_path: photoPath || null,
          photo_path: photoPath || null,
        },
      });
      if (error) throw new Error(error.message);
      setMessage(t("Paper form submitted for review."));
      setMemberId("");
      setPaperFormNo("");
      setFullName("");
      setSex("");
      setChapterId("");
      setAreaZone("");
      setDateOfBirth("");
      setPhotoPath("");
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("Action failed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-main">
      <span className="eyebrow">{t("ADMINISTRATION")}</span>
      <h1>{t("Walk-in paper-form enrollment")}</h1>
      <p>{t("Record a member who submitted a paper form. Their profile must already exist.")}</p>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <form className="panel" onSubmit={(e) => void submit(e)}>
        <label className="field">
          {t("Member ID")}
          <input
            required
            value={memberId}
            onChange={(e) => setMemberId(e.target.value)}
            maxLength={36}
          />
        </label>
        <label className="field">
          {t("Paper form number")}
          <input
            required
            value={paperFormNo}
            onChange={(e) => setPaperFormNo(e.target.value)}
            maxLength={50}
          />
        </label>
        <label className="field">
          {t("Full name")}
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={150}
          />
        </label>
        <label className="field">
          {t("Sex")}
          <select
            required
            value={sex}
            onChange={(e) => setSex(e.target.value)}
            className="form-select"
          >
            <option value="">{t("Choose an option")}</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </label>
        <label className="field">
          {t("District chapter")}
          <select
            required
            value={chapterId}
            onChange={(e) => setChapterId(e.target.value)}
            className="form-select"
          >
            <option value="">{t("Choose an option")}</option>
            {admin.data.chapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t("Area / zone")}
          <input
            required
            value={areaZone}
            onChange={(e) => setAreaZone(e.target.value)}
            maxLength={150}
          />
        </label>
        <label className="field">
          {t("Date of birth (optional)")}
          <input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
        </label>
        <label className="field">
          {t("Paper photograph (optional)")}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
        </label>
        <div className="card-actions">
          <button className="button" type="submit" disabled={busy}>
            {t("Submit paper form")}
          </button>
          <Link to="/admin" className="subtle-button">
            {t("Back to administration")}
          </Link>
        </div>
      </form>
    </main>
  );
}
