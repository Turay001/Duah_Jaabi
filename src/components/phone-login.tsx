import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate, useHydrated } from "@tanstack/react-router";
import { ArrowRight, ShieldCheck, Phone } from "lucide-react";
import { normalizePhone, phonePattern } from "@/lib/registration-core";
import { t } from "@/lib/i18n";
import { notifyAuthChange } from "@/lib/auth-presence";
import { authMode } from "@/lib/auth-mode";

const TurnstileWidget = lazy(() =>
  import("@/components/turnstile-widget").then((m) => ({ default: m.TurnstileWidget })),
);

function friendlyAuthError(
  err: { code?: string | undefined; message?: string | undefined; status?: number | undefined },
  phase: "send" | "verify" | "password",
) {
  if (import.meta.env.DEV) console.warn("[auth]", phase, err.code, err.status, err.message);
  const code = (err.code ?? "").toLowerCase();
  const msg = (err.message ?? "").toLowerCase();
  if (
    code === "over_sms_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    err.status === 429
  ) {
    return "Too many attempts. Please wait a few minutes before trying again.";
  }
  if (
    code === "sms_send_failed" ||
    code === "phone_provider_disabled" ||
    (msg.includes("sms") && msg.includes("provider"))
  ) {
    return "Phone verification is not available right now. Please try again later or contact the association.";
  }
  if (phase === "verify") {
    if (code === "otp_expired" || msg.includes("expired"))
      return "That code has expired. Request a new code and try again.";
    return "The code or number is not correct. Check it and try again.";
  }
  if (phase === "password") {
    if (
      code === "invalid_credentials" ||
      msg.includes("invalid login") ||
      msg.includes("invalid credentials")
    ) {
      return "The phone number or password is not correct.";
    }
    if (msg.includes("phone") && msg.includes("confirm"))
      return "This phone number is not ready for sign-in. Please contact the association.";
    if (err.status && err.status >= 500)
      return "The sign-in service is not available right now. Please try again later.";
    return "We could not sign you in. Check your details and try again.";
  }
  if (code === "invalid_phone_number" || msg.includes("invalid phone"))
    return "Enter a valid phone number with its country code.";
  if (err.status && err.status >= 500)
    return "The sign-in service is not available right now. Please try again later.";
  return "We could not send a code right now. Check your connection and try again.";
}

function passwordStrength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { label: "Weak", color: "#b42318" };
  if (score <= 3) return { label: "Fair", color: "#b54708" };
  return { label: "Strong", color: "#17583d" };
}

export function PhoneFields({
  onVerified,
  login = false,
}: {
  onVerified: () => void;
  login?: boolean;
}) {
  const [phone, setPhone] = useState("+232");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [siteKey, setSiteKey] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const ready = useHydrated();
  const isPassword = authMode === "password";

  useEffect(() => {
    let active = true;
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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const normalized = normalizePhone(phone);
    if (!phonePattern.test(normalized)) {
      setError("Enter a valid phone number with its country code.");
      return;
    }
    if (isPassword) {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (!login && password !== confirm) {
        setError("Passwords do not match.");
        return;
      }
    } else if (sent && !/^\d{4,8}$/.test(code)) {
      setError("Enter the verification code from your message.");
      return;
    }
    setPending(true);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      if (isPassword) {
        if (login) {
          const { assertLoginAllowed, reportPasswordLoginFailure, clearPasswordLoginFailures } =
            await import("@/lib/auth-api.functions");
          try {
            await assertLoginAllowed({ data: { phone: normalized, turnstileToken } });
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "Too many attempts. Please wait and try again later.",
            );
            return;
          }
          const { error: err } = await supabase.auth.signInWithPassword({
            phone: normalized,
            password,
          });
          if (err) {
            await reportPasswordLoginFailure({ data: { phone: normalized } }).catch(() => {});
            setError(friendlyAuthError(err, "password"));
            return;
          }
          await clearPasswordLoginFailures({ data: { phone: normalized } }).catch(() => {});
          notifyAuthChange();
          onVerified();
        } else {
          const { registerWithPassword } = await import("@/lib/auth-api.functions");
          await registerWithPassword({ data: { phone: normalized, password, turnstileToken } });
          const { error: err } = await supabase.auth.signInWithPassword({
            phone: normalized,
            password,
          });
          if (err) {
            setError(friendlyAuthError(err, "password"));
            return;
          }
          notifyAuthChange();
          onVerified();
        }
      } else if (sent) {
        const { error: err } = await supabase.auth.verifyOtp({
          phone: normalized,
          token: code,
          type: "sms",
        });
        if (err) {
          setError(friendlyAuthError(err, "verify"));
          return;
        }
        notifyAuthChange();
        onVerified();
      } else {
        if (siteKey) {
          const { assertLoginAllowed } = await import("@/lib/auth-api.functions");
          await assertLoginAllowed({ data: { phone: normalized, turnstileToken } });
        }
        const { error: err } = await supabase.auth.signInWithOtp({
          phone: normalized,
          options: { shouldCreateUser: !login },
        });
        if (err) {
          setError(friendlyAuthError(err, "send"));
          return;
        }
        setPhone(normalized);
        setSent(true);
      }
    } catch (err) {
      if (import.meta.env.DEV) console.warn("[auth] error", err);
      setError(
        err instanceof Error
          ? err.message
          : "We could not connect. Check your connection and try again.",
      );
    } finally {
      setPending(false);
    }
  }

  const strength = passwordStrength(password);

  return (
    <form onSubmit={submit}>
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {!isPassword && sent ? (
        <>
          <div className="notice">
            {t("We sent a code to")} {phone}. {t("Keep your code private.")}
          </div>
          <label className="field">
            {t("Verification code")}
            <input
              type="text"
              autoComplete="one-time-code"
              inputMode="numeric"
              value={code}
              maxLength={8}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
            />
          </label>
          <button
            type="button"
            className="subtle-button"
            onClick={() => {
              setSent(false);
              setCode("");
              setError("");
            }}
          >
            {t("Change phone number or request a new code")}
          </button>
        </>
      ) : (
        <>
          <label className="field">
            {t("Phone number")}
            <input
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              maxLength={20}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+232 76 123 456"
              required
            />
            <small>
              {t(
                isPassword
                  ? "Use the phone number you registered with. Sierra Leone’s country code is +232."
                  : "Use a phone number you can receive text messages on. Sierra Leone’s country code is +232.",
              )}
            </small>
          </label>
          {isPassword && (
            <>
              <label className="field">
                {t(login ? "Password" : "Create a password")}
                <input
                  type="password"
                  autoComplete={login ? "current-password" : "new-password"}
                  value={password}
                  minLength={8}
                  maxLength={72}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                {!login && password ? (
                  <small style={{ color: strength.color }}>
                    {t("Password strength")}: {t(strength.label)}. {t("Use at least 8 characters.")}
                  </small>
                ) : (
                  <small>
                    {t(login ? "Enter your password." : "At least 8 characters. Keep it private.")}
                  </small>
                )}
              </label>
              {!login && (
                <label className="field">
                  {t("Confirm password")}
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={confirm}
                    minLength={8}
                    maxLength={72}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                  />
                </label>
              )}
            </>
          )}
        </>
      )}
      {siteKey && !sent && (
        <Suspense fallback={null}>
          <TurnstileWidget siteKey={siteKey} onToken={setTurnstileToken} />
        </Suspense>
      )}
      {ready && (
        <div className="form-actions">
          <button className="button" disabled={pending}>
            {t(
              pending
                ? "Please wait…"
                : isPassword
                  ? login
                    ? "Sign in"
                    : "Create account"
                  : sent
                    ? "Verify phone number"
                    : "Send verification code",
            )}
            <ArrowRight size={16} />
          </button>
        </div>
      )}
      <p style={{ fontSize: 10, color: "var(--muted-foreground)", lineHeight: 1.8, marginTop: 22 }}>
        <ShieldCheck
          size={12}
          style={{ display: "inline", verticalAlign: "middle", marginRight: 6 }}
        />
        {t("Your number is kept private. We never display it on your membership card.")}
      </p>
    </form>
  );
}

export function PhoneLogin() {
  const navigate = useNavigate();
  const isPassword = authMode === "password";
  return (
    <main className="form-layout">
      <aside className="form-aside">
        <span className="eyebrow">
          <Phone size={13} />
          {t("WELCOME BACK")}
        </span>
        <h1>{t("Your community is here for you.")}</h1>
        <p>
          {t(
            isPassword
              ? "Sign in with the phone number and password you used to register."
              : "Sign in with the phone number you used to register. No password to remember — just a secure code.",
          )}
        </p>
        <div className="aside-note">
          <ShieldCheck size={20} />
          {t("Your membership information stays private and protected.")}
        </div>
      </aside>
      <section className="form-panel">
        <span className="eyebrow">{t("MEMBER SIGN IN")}</span>
        <h2>{t("Let’s get you signed in")}</h2>
        <p>
          {t(
            isPassword
              ? "Enter your phone number and password to continue."
              : "Enter your registered phone number to continue.",
          )}
        </p>
        <PhoneFields
          login
          onVerified={() => {
            void navigate({ to: "/dashboard" });
          }}
        />
        <p style={{ marginTop: 30 }}>
          {t("Not a member yet?")}{" "}
          <Link to="/register" className="text-button">
            {t("Join Duah Jaabi")}
          </Link>
        </p>
      </section>
    </main>
  );
}
