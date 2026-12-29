import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronDown, Leaf, Menu, X, Wifi } from "lucide-react";
import logo from "@/assets/duah-jaabi-logo.webp.asset.json";
import { LOCALES, t, type Locale } from "@/lib/i18n";
import { useLocale } from "@/components/locale-provider";
import { registerOffline, clearMemberCache } from "@/lib/offline";
import { useMemberSession } from "./member-session";
import { useQueryClient } from "@tanstack/react-query";
import { notifyAuthChange } from "@/lib/auth-presence";
export function SiteHeader() {
  const { signedIn } = useMemberSession();
  const { locale, selectLocale } = useLocale();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  async function signOut() {
    const { supabase } = await import("@/integrations/supabase/client");
    await supabase.auth.signOut();
    await queryClient.cancelQueries();
    queryClient.clear();
    await clearMemberCache();
    notifyAuthChange();
    await navigate({ to: "/auth", replace: true });
  }
  const [open, setOpen] = useState(false);
  const [saver, setSaver] = useState(false);
  const [ready, setReady] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    setReady(true);
    void registerOffline();
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [path]);
  return (
    <>
      <div className="topline">
        <span>{t("Rooted in culture. Growing together.")}</span>
        <span className="topline-right">
          <span className="tiny-dot" />
          {t("United worldwide")}
          <span className="top-divider" />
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
        </span>
      </div>
      <header className="site-header">
        <Link to="/" aria-label="Duah Jaabi home" className="brand">
          <img
            src={logo.url}
            alt="Duah Jaabi — Unity, Culture, Progress"
            width="121"
            height="81"
            fetchPriority="high"
          />
        </Link>
        <nav className={open ? "main-nav is-open" : "main-nav"} aria-label="Main navigation">
          <Link to="/" activeProps={{ className: "active" }} activeOptions={{ exact: true }}>
            {t("Home")}
          </Link>
          <Link to="/about" activeProps={{ className: "active" }}>
            {t("About us")}
          </Link>
          <Link to="/register" activeProps={{ className: "active" }}>
            {t("Membership")}
          </Link>
          <details className="community-menu">
            <summary>
              {t("Our community")} <ChevronDown size={13} />
            </summary>
            <div>
              {["Job Connect", "Scholarship Connect", "Learn & Mentor", "Media", "Search"].map(
                (x) => (
                  <span key={x}>
                    {t(x)}
                    <small>{t("Coming soon")}</small>
                  </span>
                ),
              )}
            </div>
          </details>
        </nav>
        <div className="header-actions">
          <>
            {signedIn ? (
              <>
                <Link to="/dashboard" className="sign-in">
                  {t("My membership")}
                </Link>
                <button className="subtle-button" onClick={() => void signOut()}>
                  {t("Sign out")}
                </button>
              </>
            ) : (
              <Link to="/login" className="sign-in">
                {t("Sign in")}
              </Link>
            )}
          </>
          <Link to="/register" className="button small">
            {t("Become a member")} <ArrowUpRight size={15} />
          </Link>
          <button
            className="menu-toggle"
            aria-label={open ? "Close navigation" : "Open navigation"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      {ready && (
        <button
          className={"data-saver " + (saver ? "enabled" : "")}
          onClick={() => {
            setSaver(!saver);
            document.documentElement.dataset["saver"] = String(!saver);
          }}
          aria-pressed={saver}
        >
          <Wifi size={13} />
          {t(saver ? "Data saver on" : "Data saver")}
        </button>
      )}
    </>
  );
}
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-intro">
        <div className="footer-name">
          Duah Jaabi<span>®</span>
        </div>
        <p>{t("One community. A shared future.")}</p>
        <span className="footer-tagline">{t("Unity • Culture • Progress")}</span>
      </div>
      <div>
        <strong>{t("Our association")}</strong>
        <Link to="/about">{t("About Duah Jaabi")}</Link>
        <Link to="/register">{t("Become a member")}</Link>
        <Link to="/dashboard">{t("Member dashboard")}</Link>
      </div>
      <div>
        <strong>{t("Here to help")}</strong>
        <Link to="/login">{t("Member sign in")}</Link>
        <Link to="/privacy">{t("Privacy policy")}</Link>
        <Link to="/terms">{t("Terms of membership")}</Link>
        <Link to="/admin">{t("Administration")}</Link>
      </div>
      <div className="footer-bottom">
        <span>{t("© 2026 Duah Jaabi. All rights reserved.")}</span>
        <span>
          <Leaf size={13} />
          {t("Made for our community, wherever you are.")}
        </span>
      </div>
    </footer>
  );
}
