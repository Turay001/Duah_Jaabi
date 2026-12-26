import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { t } from "@/lib/i18n";
import { clearPasswordChangeRequired, getPasswordChangeRequired } from "@/lib/auth-api.functions";

export function ForcePasswordChange({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["password-change-required"],
    queryFn: () => getPasswordChangeRequired(),
    staleTime: 0,
  });
  const clearFlag = useServerFn(clearPasswordChangeRequired);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (status.isLoading) return <p className="page-loading">{t("Loading…")}</p>;
  if (status.isError)
    return (
      <p className="error-message" role="alert">
        {t("Your profile could not be loaded.")}
      </p>
    );
  if (!status.data?.required) return <>{children}</>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) {
        setError("We could not change your password. Please try again.");
        return;
      }
      await clearFlag();
      await queryClient.invalidateQueries({ queryKey: ["password-change-required"] });
    } catch {
      setError("We could not connect. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="form-layout">
      <aside className="form-aside">
        <span className="eyebrow">
          <ShieldCheck size={13} /> {t("SECURITY")}
        </span>
        <h1>{t("Change your password")}</h1>
        <p>
          {t(
            "An administrator issued a temporary password for your account. Choose a new password before continuing.",
          )}
        </p>
      </aside>
      <section className="form-panel">
        <span className="eyebrow">{t("ONE-TIME STEP")}</span>
        <h2>{t("Set a new password")}</h2>
        <form onSubmit={submit}>
          {error && (
            <div className="error-message" role="alert">
              {t(error)}
            </div>
          )}
          <label className="field">
            {t("New password")}
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              minLength={8}
              maxLength={72}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <small>{t("At least 8 characters. Keep it private.")}</small>
          </label>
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
          <div className="form-actions">
            <button className="button" disabled={pending}>
              {t(pending ? "Please wait…" : "Save new password")}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
