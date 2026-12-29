import { createLazyFileRoute } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { LOCALES, t, type Locale } from "@/lib/i18n";
import { useLocale } from "@/components/locale-provider";
import { PageError, PageNotFound, PageLoading } from "@/components/route-feedback";
import { useMemberSession } from "@/components/member-session";
import { chapterOptions, draftOptions } from "@/lib/member.queries";

const RegisterSteps = lazy(() =>
  import("@/components/register-form").then((m) => ({ default: m.RegisterSteps })),
);
export const Route = createLazyFileRoute("/register")({
  component: Register,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  pendingComponent: PageLoading,
});

function Register() {
  const { locale, selectLocale } = useLocale();
  const search = Route.useSearch();
  const { signedIn } = useMemberSession();
  const draft = useQuery({ ...draftOptions, enabled: signedIn });
  const submitted = draft.data?.status === "PENDING" || draft.data?.status === "APPROVED";
  const current = submitted ? 4 : Math.min(3, Math.max(2, search.step ?? 2));

  return (
    <main className="form-layout">
      <aside className="form-aside">
        <span className="eyebrow">{t("YOUR COMMUNITY. YOUR NEXT CHAPTER.")}</span>
        <h1>
          {t("It starts with you.")}
          <br />
          {t("It grows with us.")}
        </h1>
        <p>
          {t(
            "Become part of a community built on unity, culture and progress. A few essential details are all we need to get started.",
          )}
        </p>
        <div className="aside-note">
          <ShieldCheck size={21} />
          {t("Your information is private. Optional details can be added later, at your own pace.")}
        </div>
      </aside>
      <section className="form-panel">
        <div className="form-stepper" aria-label="Registration progress">
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={n <= current ? "done" : ""} />
          ))}
        </div>
        <div className="register-topbar">
          <span className="step-label">
            {t("STEP")} {current} {t("OF")} 4 -{" "}
            {t(
              ["Membership form (A-F)", "Photo & declaration (G)", "Your next chapter"][
                current - 2
              ] ?? "Membership form (A-F)",
            )}
          </span>
          <label className="register-locale">
            {t("Language")}
            <select
              className="locale-select"
              aria-label={t("Language")}
              value={locale}
              onChange={(e) => void selectLocale(e.target.value as Locale)}
            >
              {LOCALES.map(({ code, label }) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Suspense fallback={<p>{t("Loading your registration…")}</p>}>
          <RegisterSteps current={current as 2 | 3 | 4} />
        </Suspense>
      </section>
    </main>
  );
}
