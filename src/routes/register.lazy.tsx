import { createLazyFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { LOCALES, t, type Locale } from "@/lib/i18n";
import { useLocale } from "@/components/locale-provider";
import { PageError, PageNotFound, PageLoading } from "@/components/route-feedback";
import { StepErrorBoundary } from "@/components/step-error-boundary";
import { useMemberSession } from "@/components/member-session";
import { getDraft } from "@/lib/member-api.functions";
import { useServerData } from "@/lib/use-server-data";
import { REGISTRATION_STEPS, REGISTRATION_STEP_COUNT } from "@/lib/registration-steps";

const fetchDraft = () => getDraft();

const RegisterSteps = lazy(() =>
  import("@/components/three-step-register-form").then((m) => ({
    default: m.ThreeStepRegisterForm,
  })),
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
  const navigate = useNavigate({ from: "/register" });
  const { signedIn } = useMemberSession();
  const draft = useServerData(signedIn, fetchDraft);
  const submitted = draft.data?.status === "PENDING" || draft.data?.status === "APPROVED";
  const rawStep = Number(search.step ?? 1);
  const current =
    Number.isInteger(rawStep) && rawStep >= 1 && rawStep <= REGISTRATION_STEP_COUNT ? rawStep : 1;
  const displayStep = submitted ? REGISTRATION_STEP_COUNT : current;
  const currentMeta =
    REGISTRATION_STEPS.find((s) => s.step === displayStep) ?? REGISTRATION_STEPS[0];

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
        <nav className="form-stepper wizard-stepper" aria-label={t("Registration progress")}>
          <ol className="wizard-steps">
            {REGISTRATION_STEPS.map((item) => {
              const n = item.step;
              const isDone = submitted || (!submitted && n < current);
              const isCurrent = !submitted && n === current;
              const isUpcoming = !submitted && n > current;
              const status = submitted
                ? "Completed"
                : isDone
                  ? "Completed"
                  : isCurrent
                    ? "Current"
                    : "Upcoming";
              const inner = (
                <>
                  <span className="wizard-step-num" aria-hidden="true">
                    {isDone ? "✓" : n}
                  </span>
                  <span className="wizard-step-text">
                    <span className="wizard-step-name">{t(item.title)}</span>
                    <span className="wizard-step-tag">{t(status)}</span>
                  </span>
                </>
              );
              return (
                <li key={n}>
                  {submitted ? (
                    <div className="wizard-step done">{inner}</div>
                  ) : (
                    <button
                      type="button"
                      className={`wizard-step${isCurrent ? " current" : ""}${isDone ? " done" : ""}${isUpcoming ? " upcoming" : ""}`}
                      aria-current={isCurrent ? "step" : undefined}
                      disabled={isUpcoming}
                      onClick={() => void navigate({ to: ".", search: { step: n } })}
                    >
                      {inner}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="register-topbar">
          <span className="step-label">
            {t("STEP")} {displayStep} {t("OF")} {REGISTRATION_STEP_COUNT} -{" "}
            {t(currentMeta.description)}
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
        <StepErrorBoundary resetKey={`${current}:${submitted}`} boundary="register_steps">
          <Suspense fallback={<p>{t("Loading your registration…")}</p>}>
            <RegisterSteps current={current} submitted={submitted} />
          </Suspense>
        </StepErrorBoundary>
      </section>
    </main>
  );
}
