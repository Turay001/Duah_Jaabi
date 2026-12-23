import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ShieldX, WifiOff } from "lucide-react";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { verificationOptions } from "@/lib/member.queries";
import { PageError } from "@/components/route-feedback";

// Public page: shows only name, photo, chapter, category and status. Never cached or indexed.
export const Route = createFileRoute("/verify/$token")({
  head: () => ({
    ...pageHead("Verify membership", "Check a Duah Jaabi membership card."),
    meta: [{ name: "robots", content: "noindex" }],
  }),
  loader: ({ context, params }) =>
    typeof navigator !== "undefined" && !navigator.onLine
      ? undefined
      : context.queryClient.ensureQueryData(verificationOptions(params.token)),
  component: Verify,
  errorComponent: PageError,
  pendingComponent: () => (
    <main className="auth-state">
      <p>{t("Checking this card…")}</p>
    </main>
  ),
});

function Verify() {
  const { token } = Route.useParams();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  // Never show a cached ACTIVE result while offline: a card may have been revoked.
  const { data, isLoading, isError } = useQuery({
    ...verificationOptions(token),
    enabled: online,
    retry: false,
  });
  if (!online)
    return (
      <main className="auth-state" role="status">
        <WifiOff size={42} />
        <h1>{t("Verification needs a connection")}</h1>
        <p>
          {t(
            "You are offline. Ask a chapter verifier with a connection to scan this card, so we can confirm it has not been revoked.",
          )}
        </p>
        <button className="button" onClick={() => setOnline(navigator.onLine)}>
          {t("Try again")}
        </button>
      </main>
    );
  if (isLoading)
    return (
      <main className="auth-state">
        <p>{t("Checking this card…")}</p>
      </main>
    );
  if (isError)
    return (
      <main className="auth-state">
        <ShieldX size={42} />
        <h1>{t("Verification is temporarily unavailable")}</h1>
        <p>{t("Please check your connection and try again.")}</p>
      </main>
    );
  if (!data)
    return (
      <main className="auth-state">
        <ShieldX size={42} />
        <h1>{t("Card not recognised")}</h1>
        <p>{t("This code is not a valid Duah Jaabi membership card.")}</p>
        <Link className="button" to="/">
          {t("Go home")}
        </Link>
      </main>
    );
  const ok = data.status === "ACTIVE";
  const statusLabel =
    data.status === "ACTIVE"
      ? "ACTIVE MEMBER"
      : data.status === "SUSPENDED"
        ? "MEMBERSHIP SUSPENDED"
        : "MEMBERSHIP REVOKED";
  return (
    <main className="auth-state">
      {ok ? <BadgeCheck size={46} style={{ color: "var(--primary)" }} /> : <ShieldX size={46} />}
      <span className="status-pill" role="status">
        {t(statusLabel)}
      </span>
      {data.photoUrl && (
        <img
          className="photo-thumb"
          src={data.photoUrl}
          alt={`Photograph of ${data.name}`}
          style={{ maxHeight: 160, maxWidth: 130 }}
        />
      )}
      <h1>{data.name}</h1>
      <p>
        {t(data.category)} · {data.chapter}
      </p>
    </main>
  );
}
