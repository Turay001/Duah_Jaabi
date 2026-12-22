import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { BadgeCheck, ShieldX } from "lucide-react";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { verificationOptions } from "@/lib/member.queries";
import { PageError, PageLoading } from "@/components/route-feedback";

// Public page: shows only name, photo, chapter, category and status. Never cached or indexed.
export const Route = createFileRoute("/verify/$token")({
  head: () => ({
    ...pageHead("Verify membership", "Check a Duah Jaabi membership card."),
    meta: [{ name: "robots", content: "noindex" }],
  }),
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(verificationOptions(params.token)),
  component: Verify,
  errorComponent: PageError,
  pendingComponent: PageLoading,
});

function Verify() {
  const { token } = Route.useParams();
  const { data } = useSuspenseQuery(verificationOptions(token));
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
  return (
    <main className="auth-state">
      {ok ? <BadgeCheck size={46} style={{ color: "var(--primary)" }} /> : <ShieldX size={46} />}
      <span className="status-pill" role="status">
        {t(ok ? "ACTIVE MEMBER" : "MEMBERSHIP REVOKED")}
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
