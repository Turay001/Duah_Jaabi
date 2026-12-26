import { useState } from "react";
import { Link, useNavigate, useHydrated } from "@tanstack/react-router";
import { ArrowRight, ShieldCheck, Phone } from "lucide-react";
import { normalizePhone, phonePattern } from "@/lib/registration-core";
import { t } from "@/lib/i18n";
import { notifyAuthChange } from "@/lib/auth-presence";

function friendlyAuthError(
  err: { code?: string | undefined; message?: string | undefined; status?: number | undefined },
  phase: "send" | "verify",
) {
  if (import.meta.env.DEV) console.warn("[auth]", phase, err.code, err.status, err.message);
  const code = (err.code ?? "").toLowerCase();
  const msg = (err.message ?? "").toLowerCase();
  if (code === "over_sms_send_rate_limit" || code === "over_request_rate_limit" || err.status === 429) {
    return "Too many attempts. Please wait a few minutes before trying again.";
  }
  if (code === "sms_send_failed" || code === "phone_provider_disabled" || msg.includes("sms") && msg.includes("provider")) {
    return "Phone verification is not available right now. Please try again later or contact the association.";
  }
  if (phase === "verify") {
    if (code === "otp_expired" || msg.includes("expired")) return "That code has expired. Request a new code and try again.";
    return "The code or number is not correct. Check it and try again.";
  }
  if (code === "invalid_phone_number" || msg.includes("invalid phone")) return "Enter a valid phone number with its country code.";
  if (err.status && err.status >= 500) return "The sign-in service is not available right now. Please try again later.";
  return "We could not send a code right now. Check your connection and try again.";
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
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const ready = useHydrated();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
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
      if (import.meta.env.DEV) console.warn("[auth] network", err);
      setError("We could not connect. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {!sent ? (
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
              "Use a phone number you can receive text messages on. Sierra Leone’s country code is +232.",
            )}
          </small>
        </label>
      ) : (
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
      )}
      {ready && (
        <div className="form-actions">
          <button className="button" disabled={pending}>
            {t(pending ? "Please wait…" : sent ? "Verify phone number" : "Send verification code")}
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
            "Sign in with the phone number you used to register. No password to remember — just a secure code.",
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
        <p>{t("Enter your registered phone number to continue.")}</p>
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
