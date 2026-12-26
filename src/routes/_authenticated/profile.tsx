import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { chapterOptions, dashboardOptions } from "@/lib/member.queries";
import { saveOptionalProfile, saveRegistration } from "@/lib/member-api.functions";
import { PageError, PageNotFound, PageLoading } from "@/components/route-feedback";
import { PaperForm } from "@/components/paper-form";
import {
  emptyOptional,
  optionalFromProfile,
  multiValue,
  type CoreFields,
  type OptionalFields,
  type SectionId,
} from "@/lib/paper-form-core";
import { emptyRegistration } from "@/lib/registration-core";

type DashboardData = {
  profile?: Record<string, unknown> & {
    phone?: string | null;
    status?: string | null;
    paper_form_no?: string | null;
  };
  privateFields?: Record<string, string> | null;
};

export const Route = createFileRoute("/_authenticated/profile")({
  head: () =>
    pageHead(
      "Complete your profile",
      "Optional details. Share only what you are comfortable with.",
    ),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(dashboardOptions),
      context.queryClient.ensureQueryData(chapterOptions),
    ]),
  component: Profile,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  pendingComponent: PageLoading,
});

function Profile() {
  const { data } = useQuery(dashboardOptions);
  const chapters = useQuery(chapterOptions);
  const [core, setCoreState] = useState<CoreFields>(emptyRegistration as CoreFields);
  const [optional, setOptionalState] = useState<OptionalFields>(emptyOptional);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingSection, setSavingSection] = useState<SectionId | null>(null);
  const [lastSavedSection, setLastSavedSection] = useState<SectionId | null>(null);
  const queryClient = useQueryClient();
  const saveOptional = useServerFn(saveOptionalProfile);
  const saveCore = useServerFn(saveRegistration);

  useEffect(() => {
    if (!data) return;
    const p = ((data as DashboardData | undefined)?.profile ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
    setCoreState({
      full_name: str("full_name"),
      sex: str("sex") as CoreFields["sex"],
      category: (str("category") || "Ordinary") as CoreFields["category"],
      chapter_id: str("chapter_id"),
      area_zone: str("area_zone"),
      date_of_birth: str("date_of_birth"),
      photo_path: str("photo_path"),
    });
    setOptionalState(
      optionalFromProfile(p, (data as DashboardData | undefined)?.privateFields ?? null),
    );
  }, [data]);

  const mutation = useMutation({
    mutationFn: async (section?: SectionId) => {
      setError("");
      // Save optional profile fields (allowed for any signed-in member).
      await saveOptional({
        data: {
          ...optional,
          languages: multiValue(optional.languages, optional.languages_other).join(", "),
          serve_areas: multiValue(optional.serve_areas, optional.serve_areas_other).join(", "),
        },
      } as never);
      // Only draft/rejected members can update core registration fields.
      const status = (data as DashboardData | undefined)?.profile?.status;
      if (status === "DRAFT" || status === "REJECTED") {
        await saveCore({
          data: {
            details: core,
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
      }
      return section ?? null;
    },
    onSuccess: (section) => {
      void queryClient.invalidateQueries({ queryKey: ["my-membership"] });
      void queryClient.invalidateQueries({ queryKey: ["my-draft"] });
      if (section) setLastSavedSection(section);
      setNotice(t("Your profile was saved."));
    },
    onError: (e) =>
      setError(
        e instanceof Error ? e.message : "Your profile could not be saved. Please try again.",
      ),
  });

  const onSaveSection = async (section: SectionId) => {
    setSavingSection(section);
    try {
      await mutation.mutateAsync(section);
    } finally {
      setSavingSection(null);
    }
  };

  const phone = (data as DashboardData | undefined)?.profile?.phone ?? "";
  const status = (data as DashboardData | undefined)?.profile?.status as string | undefined;

  return (
    <main className="page-main">
      <span className="eyebrow">{t("OPTIONAL")}</span>
      <h1>{t("Complete your profile")}</h1>
      <p className="page-intro">
        {t(
          "Everything here follows the Duah Jaabi paper form. Required fields are marked. Family and next-of-kin details are encrypted and visible only to you and your chapter administrators. They never appear in any directory.",
        )}
      </p>
      {status === "PENDING" || status === "APPROVED" ? (
        <p className="small-note">
          {t(
            "Your registration has already been submitted. You can still update your optional profile details here.",
          )}
        </p>
      ) : null}
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      <PaperForm
        core={core}
        optional={optional}
        phone={phone}
        chapters={
          (chapters.data as { id: string; name: string; region?: string | null }[] | undefined) ??
          []
        }
        onCoreChange={(patch) => {
          setNotice("");
          setCoreState((c) => ({ ...c, ...patch }));
        }}
        onOptionalChange={(patch) => {
          setNotice("");
          setOptionalState((o) => ({ ...o, ...patch }));
        }}
        onSaveSection={onSaveSection}
        savingSection={savingSection}
        lastSavedSection={lastSavedSection}
        declarationDone={status === "PENDING" || status === "APPROVED"}
        {...(((data as DashboardData | undefined)?.profile?.paper_form_no) ? { formNo: String((data as DashboardData | undefined)?.profile?.paper_form_no) } : {})}
        error=""
        printOwn
      />

      <section className="panel" style={{ marginTop: 18 }}>
        <h2>{t("Privacy choices")}</h2>
        <label className="check-field">
          <input
            type="checkbox"
            checked={optional.directory_opt_in}
            onChange={(e) =>
              setOptionalState((o) => ({ ...o, directory_opt_in: e.target.checked }))
            }
          />
          <span>{t("Show my name and chapter in the member directory when it opens.")}</span>
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={optional.contact_visible}
            onChange={(e) => setOptionalState((o) => ({ ...o, contact_visible: e.target.checked }))}
          />
          <span>{t("Let other members see my contact details.")}</span>
        </label>
        <div className="form-actions">
          <Link to="/dashboard" className="subtle-button">
            {t("Back to dashboard")}
          </Link>
          <button
            className="button"
            disabled={mutation.isPending}
            onClick={() => void mutation.mutate(undefined)}
          >
            {t(mutation.isPending ? "Saving..." : "Save profile")}
          </button>
        </div>
      </section>
    </main>
  );
}
