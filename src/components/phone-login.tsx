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
const PhoneCountryField = lazy(() =>
  import("@/components/phone-country-field").then((m) => ({ default: m.PhoneCountryField })),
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
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    err.status === 429
  ) {
    return "Too many requests. Please wait a few minutes and try again.";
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
    return "The code or email address is not correct. Check it and try again.";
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

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function PhoneFields({
  onVerified,
  login = false,
  global = false,
  initialPhone = "",
}: {
  onVerified: () => void;
  login?: boolean;
  /** Public registration only: country calling-code picker instead of the +232 login input. */
  global?: boolean;
  initialPhone?: string;
}) {
  const [phone, setPhone] = useState(global && initialPhone ? initialPhone : "+232");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [siteKey, setSiteKey] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [localMailboxUrl, setLocalMailboxUrl] = useState("");
  const [localCode, setLocalCode] = useState("");
  const [usePhonePassword, setUsePhonePassword] = useState(false);
  const ready = useHydrated();
  const isPassword = authMode === "password";
  const isEmail = authMode === "email";
  const isSms = authMode === "sms_otp";
  const showPhonePassword = isPassword || (isEmail && usePhonePassword);

  useEffect(() => {
    let active = true;
    void import("@/lib/auth-api.functions")
      .then((m) => m.getPublicAuthConfig())
      .then((cfg) => {
        if (active) {
          setSiteKey(cfg.turnstileSiteKey);
          setLocalMailboxUrl(cfg.localMailboxUrl ?? "");
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (showPhonePassword) {
      const normalized = normalizePhone(phone);
      if (!phonePattern.test(normalized)) {
        setError("Enter a valid phone number with its country code.");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (!login && isPassword && password !== confirm) {
        setError("Passwords do not match.");
        return;
      }
      setPending(true);
      try {
        const { supabase } = await import("@/integrations/supabase/client");
        if (login || (isEmail && usePhonePassword)) {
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
      return;
    }

    if (isEmail) {
      const normalizedEmail = email.trim().toLowerCase();
      if (!isValidEmail(normalizedEmail)) {
        setError("Enter a valid email address.");
        return;
      }
      if (sent && !/^\d{6,8}$/.test(code.trim())) {
        setError("Enter the 6-digit code from your email.");
        return;
      }
      setPending(true);
      try {
        const { supabase } = await import("@/integrations/supabase/client");
        if (sent) {
          const { assertEmailOtpAllowed, reportEmailOtpFailure, clearEmailOtpFailures } =
            await import("@/lib/auth-api.functions");
          try {
            await assertEmailOtpAllowed({ data: { email: normalizedEmail, turnstileToken } });
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "Too many attempts. Please wait and try again later.",
            );
            return;
          }
          const { error: err } = await supabase.auth.verifyOtp({
            email: normalizedEmail,
            token: code.trim(),
            type: "email",
          });
          if (err) {
            await reportEmailOtpFailure({ data: { email: normalizedEmail } }).catch(() => {});
            setError(friendlyAuthError(err, "verify"));
            return;
          }
          await clearEmailOtpFailures({ data: { email: normalizedEmail } }).catch(() => {});
          notifyAuthChange();
          onVerified();
        } else {
          const { requestEmailOtp, getLocalDevOtpCode, getPublicAuthConfig } =
            await import("@/lib/auth-api.functions");
          const requestedAt = new Date().toISOString();
          await requestEmailOtp({ data: { email: normalizedEmail, turnstileToken } });
          setEmail(normalizedEmail);
          setSent(true);
          setTurnstileToken("");
          const mailbox =
            localMailboxUrl ||
            (await getPublicAuthConfig().catch(() => null))?.localMailboxUrl ||
            "";
          if (mailbox) {
            setLocalMailboxUrl(mailbox);
            void (async () => {
              for (let attempt = 0; attempt < 4; attempt++) {
                try {
                  const res = await getLocalDevOtpCode({
                    data: { email: normalizedEmail, since: requestedAt },
                  });
                  if (res.code) {
                    setLocalCode(res.code);
                    return;
                  }
                } catch {
                  return;
                }
                await new Promise((r) => setTimeout(r, 400));
              }
            })();
          }
        }
      } catch (err) {
        if (import.meta.env.DEV) console.warn("[auth] error", err);
        setError(err instanceof Error ? err.message : friendlyAuthError({}, "send"));
      } finally {
        setPending(false);
      }
      return;
    }

    // SMS OTP mode
    const normalized = normalizePhone(phone);
    if (!phonePattern.test(normalized)) {
      setError("Enter a valid phone number with its country code.");
      return;
    }
    if (sent && !/^\d{4,8}$/.test(code)) {
      setError("Enter the verification code from your message.");
      return;
    }
    setPending(true);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      if (sent) {
        const { assertSmsOtpAllowed, reportSmsOtpFailure, clearSmsOtpFailures } =
          await import("@/lib/auth-api.functions");
        try {
          await assertSmsOtpAllowed({ data: { phone: normalized, turnstileToken } });
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Too many attempts. Please wait and try again later.",
          );
          return;
        }
        const { error: err } = await supabase.auth.verifyOtp({
          phone: normalized,
          token: code,
          type: "sms",
        });
        if (err) {
          await reportSmsOtpFailure({ data: { phone: normalized } }).catch(() => {});
          setError(friendlyAuthError(err, "verify"));
          return;
        }
        await clearSmsOtpFailures({ data: { phone: normalized } }).catch(() => {});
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

      {isEmail && !usePhonePassword ? (
        <>
          {localMailboxUrl && (
            <div className="notice" role="status">
              {t("Local development: codes go to the local mailbox, not your email inbox.")}{" "}
              <a href={localMailboxUrl} target="_blank" rel="noreferrer">
                {t("Open local mailbox")}
              </a>
              {localCode && (
                <>
                  {" "}
                  {t("Your local 6-digit code is")} <strong>{localCode}</strong>
                </>
              )}
            </div>
          )}
          {sent ? (
            <>
              <div className="notice">
                {t("We sent a 6-digit code to")} {email}. {t("Keep your code private.")}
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
                  setTurnstileToken("");
                  setLocalCode("");
                }}
              >
                {t("Use a different email address or request a new code")}
              </button>
            </>
          ) : (
            <>
              <label className="field">
                {t("Email address")}
                <input
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  maxLength={254}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                />
                <small>
                  {t("We will send a 6-digit code to this email. No password to remember.")}
                </small>
              </label>
              {login && (
                <button
                  type="button"
                  className="subtle-button"
                  onClick={() => {
                    setUsePhonePassword(true);
                    setError("");
                    setSent(false);
                    setCode("");
                  }}
                >
                  {t("I don't have an email address")}
                </button>
              )}
            </>
          )}
        </>
      ) : showPhonePassword ? (
        <>
          {isEmail && (
            <div className="notice">
              {t(
                "Sign in with the phone number and temporary password given to you by your chapter admin. You will be asked to change the password.",
              )}
            </div>
          )}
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
              {t("Use the phone number you registered with. Sierra Leone's country code is +232.")}
            </small>
          </label>
          <label className="field">
            {t(login || usePhonePassword ? "Password" : "Create a password")}
            <input
              type="password"
              autoComplete={login || usePhonePassword ? "current-password" : "new-password"}
              value={password}
              minLength={8}
              maxLength={72}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {!login && isPassword && password ? (
              <small style={{ color: strength.color }}>
                {t("Password strength")}: {t(strength.label)}. {t("Use at least 8 characters.")}
              </small>
            ) : (
              <small>
                {t(
                  login || usePhonePassword
                    ? "Enter your password."
                    : "At least 8 characters. Keep it private.",
                )}
              </small>
            )}
          </label>
          {!login && isPassword && (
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
          {isEmail && (
            <button
              type="button"
              className="subtle-button"
              onClick={() => {
                setUsePhonePassword(false);
                setError("");
                setPassword("");
                setConfirm("");
              }}
            >
              {t("Use email code instead")}
            </button>
          )}
        </>
      ) : isSms && sent ? (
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
      ) : global ? (
        <Suspense fallback={null}>
          <PhoneCountryField id="verify-phone" value={phone} onChange={setPhone} />
        </Suspense>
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
                "Use a phone number you can receive text messages on. Sierra Leone's country code is +232.",
              )}
            </small>
          </label>
        </>
      )}

      {siteKey && !sent && !usePhonePassword && isEmail && (
        <Suspense fallback={null}>
          <TurnstileWidget siteKey={siteKey} onToken={setTurnstileToken} />
        </Suspense>
      )}
      {siteKey && !sent && !isEmail && (
        <Suspense fallback={null}>
          <TurnstileWidget siteKey={siteKey} onToken={setTurnstileToken} />
        </Suspense>
      )}
      {siteKey && usePhonePassword && (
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
                : showPhonePassword
                  ? "Sign in"
                  : isEmail
                    ? sent
                      ? "Verify code"
                      : "Send verification code"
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
        {t(
          isEmail
            ? "Your email is kept private. We use it only for sign-in and important account messages."
            : "Your number is kept private. We never display it on your membership card.",
        )}
      </p>
    </form>
  );
}

export function PhoneLogin() {
  const navigate = useNavigate();
  const isPassword = authMode === "password";
  const isEmail = authMode === "email";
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
            isEmail
              ? "Sign in with the email address you used to register. We will send you a secure code."
              : isPassword
                ? "Sign in with the phone number and password you used to register."
                : "Sign in with the phone number you used to register. No password to remember - just a secure code.",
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
            isEmail
              ? "Enter your email address to receive a sign-in code."
              : isPassword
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
