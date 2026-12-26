import { createFileRoute, Link, useNavigate, useHydrated } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { authMode } from "@/lib/auth-mode";
import { PhoneFields } from "@/components/phone-login";
import { PageError, PageNotFound, PageLoading } from "@/components/route-feedback";
import { useMemberSession } from "@/components/member-session";
import { chapterOptions, draftOptions } from "@/lib/member.queries";
const RegisterSteps = lazy(() =>
  import("@/components/register-form").then((m) => ({ default: m.RegisterSteps })),
);
export const Route = createFileRoute("/register")({
  validateSearch: (s: Record<string, unknown>): { step?: number } =>
    typeof s["step"] === "number" ? { step: s["step"] } : {},
  head: () =>
    pageHead(
      "Become a member",
      "Join Duah Jaabi in a few simple steps. Your chapter reviews your registration.",
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(chapterOptions),
  component: Register,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  pendingComponent: PageLoading,
});
function Register() {
  const navigate = useNavigate({ from: "/register" });
  const search = Route.useSearch();
  const step = Math.min(4, Math.max(1, search.step ?? 1));
  useSuspenseQuery(chapterOptions);
  const { signedIn, ready } = useMemberSession();
  const hydrated = useHydrated();
  const draft = useQuery({ ...draftOptions, enabled: signedIn });
  useEffect(() => {
    if (
      step === 1 &&
      draft.data &&
      (draft.data.status === "DRAFT" || draft.data.status === "REJECTED")
    )
      void navigate({ to: ".", search: { step: 2 }, replace: true });
  }, [draft.data, step, navigate]);
  const submitted = draft.data?.status === "PENDING" || draft.data?.status === "APPROVED";
  const current = submitted ? 4 : !signedIn ? 1 : step;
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
        <span className="step-label">
          {t("STEP")} {current} {t("OF")} 4 ·{" "}
          {t(
            [
              authMode === "password" ? "Create your account" : "Verify your phone",
              "Membership form (A–F)",
              "Photo & declaration (G)",
              "Your next chapter",
            ][current - 1] ?? "Registration",
          )}
        </span>
        {!ready && hydrated ? (
          <p>{t("Checking your membership…")}</p>
        ) : current === 1 ? (
          <>
            <h2>
              {t(authMode === "password" ? "Create your account" : "Let’s make a connection")}
            </h2>
            <p>
              {t(
                authMode === "password"
                  ? "Enter your phone number and create a password. Your number is not verified by SMS in this mode; your chapter will confirm it during approval."
                  : "Verify your phone number to begin. We’ll send you a secure code by text message.",
              )}
            </p>
            <PhoneFields
              onVerified={() => {
                void navigate({ to: ".", search: { step: 2 } });
              }}
            />
            <p style={{ marginTop: 26 }}>
              {t("Already a member?")}{" "}
              <Link to="/login" className="text-button">
                {t("Sign in")}
              </Link>
            </p>
          </>
        ) : (
          <Suspense fallback={<p>{t("Loading your registration…")}</p>}>
            <RegisterSteps current={current as 2 | 3 | 4} />
          </Suspense>
        )}
      </section>
    </main>
  );
}
