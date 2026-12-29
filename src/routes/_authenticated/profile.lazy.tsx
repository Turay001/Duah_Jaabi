import { createLazyFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { chapterOptions, dashboardOptions } from "@/lib/member.queries";
import { saveOptionalProfile, saveRegistration } from "@/lib/member-api.functions";
import { PageError, PageNotFound, PageLoading } from "@/components/route-feedback";
import { PaperForm } from "@/components/paper-form";
import { AccountEmailPanel } from "@/components/account-email";
import {
  emptyOptional,
  optionalFromProfile,
  multiValue,
  type CoreFields,
  type OptionalFields,
  type SectionId,
} from "@/lib/paper-form-core";
import { chapterForCountry, emptyRegistration } from "@/lib/registration-core";

type DashboardData = {
  profile?: Record<string, unknown> & {
    phone?: string | null;
    status?: string | null;
    paper_form_no?: string | null;
  };
  privateFields?: Record<string, string> | null;
};
export const Route = createLazyFileRoute("/_authenticated/profile")({
  component: Profile,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  pendingComponent: PageLoading
});

function Profile() {
  const { data } = useQuery(dashboardOptions);
  const chapters = useQuery(chapterOptions);
  const [core, setCoreStateRaw] = useState<CoreFields>(emptyRegistration as CoreFields);
  const [optional, setOptionalStateRaw] = useState<OptionalFields>(emptyOptional);
  const [phoneValue, setPhoneValueState] = useState("");
  const coreRef = useRef(core);
  const optionalRef = useRef(optional);
  const phoneRef = useRef(phoneValue);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const hasLocalEdits = useRef(false);
  const setOptionalState = (next: OptionalFields) => {
    hasLocalEdits.current = true;
    optionalRef.current = next;
    setOptionalStateRaw(next);
  };
  const setCoreState = (next: CoreFields) => {
    hasLocalEdits.current = true;
    coreRef.current = next;
    setCoreStateRaw(next);
  };
  const setPhoneValue = (next: string) => {
    hasLocalEdits.current = true;
    phoneRef.current = next;
    setPhoneValueState(next);
  };
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingSection, setSavingSection] = useState<SectionId | null>(null);
  const [lastSavedSection, setLastSavedSection] = useState<SectionId | null>(null);
  const queryClient = useQueryClient();
  const saveOptional = useServerFn(saveOptionalProfile);
  const saveCore = useServerFn(saveRegistration);

  useEffect(() => {
    if (!data || hasLocalEdits.current) return;
    const p = ((data as DashboardData | undefined)?.profile ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
    setCoreState({
      full_name: str("full_name"),
      sex: str("sex") as CoreFields["sex"],
      category: (str("category") || "Ordinary") as CoreFields["category"],
      country_of_residence: str("country_of_residence"),
      residence_district: str("residence_district"),
      residence_region: str("residence_region"),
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
      // Serialize saves so a staggered autosave can never overwrite newer edits.
      // Always read the latest form state at execution time.
      const run = async () => {
        const currentOptional = optionalRef.current;
        const currentPhone = phoneRef.current;
        const currentCore = coreRef.current;
        await saveOptional({
          data: {
            ...currentOptional,
            languages: multiValue(currentOptional.languages, currentOptional.languages_other).join(
              ", ",
            ),
            serve_areas: multiValue(
              currentOptional.serve_areas,
              currentOptional.serve_areas_other,
            ).join(", "),
            country_of_residence: currentCore.country_of_residence,
            residence_district: currentCore.residence_district,
            residence_region: currentCore.residence_region,
            chapter_id: currentCore.chapter_id,
            phone: currentPhone,
          },
        } as never);
        // Only draft/rejected members can update core registration fields.
        const status = (data as DashboardData | undefined)?.profile?.status;
        if (status === "DRAFT" || status === "REJECTED") {
          await saveCore({
            data: {
              details: coreRef.current,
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
      };
      const next = saveQueue.current.then(run, run);
      saveQueue.current = next.catch(() => undefined);
      return next;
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
  useEffect(() => {
    if (phone) {
      phoneRef.current = phone;
      setPhoneValueState(phone);
    }
  }, [phone]);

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
          (chapters.data as
            | {
                id: string;
                name: string;
                region?: string | null;
                international?: boolean;
                branch_code?: string;
              }[]
            | undefined) ?? []
        }
        countryPicker
        onCoreChange={(patch) => {
          setNotice("");
          const next = { ...coreRef.current, ...patch };
          if (patch.country_of_residence !== undefined) {
            next.chapter_id = chapterForCountry(patch.country_of_residence, chapters.data ?? []);
          }
          setCoreState(next);
        }}
        onOptionalChange={(patch) => {
          setNotice("");
          setOptionalState({ ...optionalRef.current, ...patch });
        }}
        onPhoneChange={setPhoneValue}
        onSaveSection={onSaveSection}
        savingSection={savingSection}
        lastSavedSection={lastSavedSection}
        declarationDone={status === "PENDING" || status === "APPROVED"}
        {...(((data as DashboardData | undefined)?.profile?.paper_form_no) ? { formNo: String((data as DashboardData | undefined)?.profile?.paper_form_no) } : {})}
        error=""
        printOwn
      />

      <AccountEmailPanel profileEmail={optional.email} />

      <section className="panel" style={{ marginTop: 18 }}>
        <h2>{t("Privacy choices")}</h2>
        <label className="check-field">
          <input
            type="checkbox"
            checked={optional.directory_opt_in}
            onChange={(e) =>
              setOptionalState({ ...optionalRef.current, directory_opt_in: e.target.checked })
            }
          />
          <span>{t("Show my name and chapter in the member directory when it opens.")}</span>
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={optional.contact_visible}
            onChange={(e) =>
              setOptionalState({ ...optionalRef.current, contact_visible: e.target.checked })
            }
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
