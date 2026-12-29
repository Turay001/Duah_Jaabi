import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";

const TurnstileWidget = lazy(() =>
  import("@/components/turnstile-widget").then((m) => ({ default: m.TurnstileWidget })),
);

export function AccountEmailPanel({ profileEmail }: { profileEmail?: string | null }) {
  const [shadow, setShadow] = useState(false);
  const [verified, setVerified] = useState(false);
  const [email, setEmail] = useState(profileEmail || "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [siteKey, setSiteKey] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active && data.user?.email?.toLowerCase().endsWith("@members.invalid")) {
        setShadow(true);
      }
    });
    void import("@/lib/auth-api.functions")
      .then((m) => m.getPublicAuthConfig())
      .then((cfg) => {
        if (active) setSiteKey(cfg.turnstileSiteKey);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const onToken = useCallback((token: string) => setTurnstileToken(token), []);

  if (verified)
    return (
      <section className="panel" style={{ marginTop: 18 }} role="status">
        <div className="notice">
          {t("Email verified. You can now sign in with this email address.")}
        </div>
      </section>
    );

  if (!shadow) return null;

  async function sendCode() {
    setError("");
    setMessage("");
    setPending(true);
    try {
      const { requestProfileEmailVerification } = await import("@/lib/auth-api.functions");
      await requestProfileEmailVerification({
        data: { email: email.trim(), turnstileToken },
      });
      setSent(true);
      setMessage(t("We sent a 6-digit code to your email address. Enter it below to verify."));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Could not send a verification code."));
    } finally {
      setPending(false);
    }
  }

  async function verifyCode() {
    setError("");
    setMessage("");
    setPending(true);
    try {
      const { verifyProfileEmailCode } = await import("@/lib/auth-api.functions");
      await verifyProfileEmailCode({
        data: {
          email: email.trim(),
          token: code.trim(),
          turnstileToken,
        },
      });
      setSent(false);
      setCode("");
      setShadow(false);
      setVerified(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : t("The code is not correct. Check it and try again."),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel" style={{ marginTop: 18 }} aria-label={t("Email sign-in")}>
      <h2>{t("Add an email address for code sign-in")}</h2>
      <p>
        {t(
          "Your account was created without an email. Add one now to sign in with a 6-digit code. One account is allowed per email address.",
        )}
      </p>
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <label className="field">
        {t("Email address")}
        <input
          type="email"
          autoComplete="email"
          value={email}
          maxLength={254}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          required
        />
      </label>
      {sent ? (
        <>
          <label className="field">
            {t("Verification code")}
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              maxLength={8}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
            />
          </label>
          <div className="form-actions">
            <button
              type="button"
              className="button"
              disabled={pending}
              onClick={() => void verifyCode()}
            >
              {t(pending ? "Please wait…" : "Verify email")}
            </button>
            <button
              type="button"
              className="subtle-button"
              onClick={() => {
                setSent(false);
                setCode("");
                setError("");
              }}
            >
              {t("Change email address")}
            </button>
          </div>
        </>
      ) : (
        <div className="form-actions">
          <button
            type="button"
            className="button"
            disabled={pending || !email.includes("@")}
            onClick={() => void sendCode()}
          >
            {t(pending ? "Please wait…" : "Send verification code")}
          </button>
        </div>
      )}
      {siteKey && (
        <Suspense fallback={null}>
          <TurnstileWidget siteKey={siteKey} onToken={onToken} />
        </Suspense>
      )}
    </section>
  );
}
