import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { adminOptions } from "@/lib/member.queries";
import { approveMember, adminAction, recordFee, updateChapter } from "@/lib/member-api.functions";
import { markContactChecked, resetMemberPassword } from "@/lib/auth-api.functions";
import { supabase } from "@/integrations/supabase/client";
import { PageError, PageNotFound } from "@/components/route-feedback";
import { AdminDeletionProcessing, AdminRoleManagement } from "@/components/admin-features";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    ...pageHead("Administration", "Membership administration."),
    meta: [{ name: "robots", content: "noindex" }],
  }),
  component: Admin,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

function AdminWalkInLink() {
  return (
    <p>
      <Link to="/admin/walk-in" className="subtle-button">
        {t("Walk-in paper-form enrollment")}
      </Link>
    </p>
  );
}

type Growth = {
  registered: number;
  verified: number;
  active: number;
  chapters: { name: string; registered: number; verified: number }[];
  heard_via: { source: string; members: number }[];
};

// Second factor (TOTP). Admin data stays hidden until the session is AAL2.
function MfaGate({ onDone }: { onDone: () => void }) {
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setError("");
    const { data: list } = await supabase.auth.mfa.listFactors();
    const existing = list?.totp?.find((f) => f.status === "verified");
    if (existing) {
      setFactor({ id: existing.id, qr: "", secret: "" });
      setBusy(false);
      return;
    }
    for (const f of list?.all ?? [])
      if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error: e } = await supabase.auth.mfa.enroll({ factorType: "totp" });
    setBusy(false);
    if (e || !data) {
      setError("Second factor setup failed. Please try again.");
      return;
    }
    setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function verify() {
    if (!factor) return;
    setBusy(true);
    setError("");
    const { data: ch, error: ce } = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (ce || !ch) {
      setBusy(false);
      setError("Could not start verification.");
      return;
    }
    const { error: ve } = await supabase.auth.mfa.verify({
      factorId: factor.id,
      challengeId: ch.id,
      code: code.trim(),
    });
    if (ve) {
      setBusy(false);
      setError("That code was not accepted.");
      return;
    }
    await supabase.auth.refreshSession();
    setBusy(false);
    onDone();
  }
  return (
    <section className="panel" style={{ maxWidth: 480 }}>
      <h2>{t("Second factor required")}</h2>
      <p>
        {t(
          "Administrator accounts must confirm with an authenticator app before member records can be opened.",
        )}
      </p>
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {!factor ? (
        <button className="button" disabled={busy} onClick={() => void start()}>
          {t("Continue")}
        </button>
      ) : (
        <>
          {factor.qr && (
            <>
              <img src={factor.qr} alt="Authenticator QR code" width="180" height="180" />
              <p>
                {t("Scan with your authenticator app, or enter this key:")}{" "}
                <code>{factor.secret}</code>
              </p>
            </>
          )}
          <label className="field">
            {t("6-digit code")}
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <button
            className="button"
            disabled={busy || code.trim().length !== 6}
            onClick={() => void verify()}
          >
            {t("Verify")}
          </button>
        </>
      )}
    </section>
  );
}

type DialogState =
  | {
      kind: "reject" | "revoke" | "suspend" | "reinstate" | "resetpw";
      memberId: string;
      name: string;
    }
  | { kind: "fee"; memberId: string; name: string }
  | { kind: "chapter"; id: string; name: string; branch_code: string }
  | null;

function Admin() {
  const [page, setPage] = useState(0);
  const { data, isLoading, isError, refetch } = useQuery(adminOptions(page));
  const queryClient = useQueryClient();
  const approve = useServerFn(approveMember),
    act = useServerFn(adminAction),
    fee = useServerFn(recordFee),
    chapterFn = useServerFn(updateChapter),
    markChecked = useServerFn(markContactChecked),
    resetPw = useServerFn(resetMemberPassword);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [reasonText, setReasonText] = useState("");
  const [feeAmount, setFeeAmount] = useState("");
  const [feeReceipt, setFeeReceipt] = useState("");
  const [chapterCode, setChapterCode] = useState("");
  const [contactNote, setContactNote] = useState<Record<string, string>>({});
  const [tempPasswordShown, setTempPasswordShown] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-members"] });
  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setNotice("Saved.");
      setDialog(null);
      setReasonText("");
      setFeeAmount("");
      setFeeReceipt("");
      void refresh();
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Action failed."),
  });

  if (isLoading)
    return (
      <main className="page-main" aria-label="Loading">
        <div className="skeleton" />
      </main>
    );
  if (isError || !data)
    return (
      <main className="auth-state">
        <h1>{t("Administration could not be loaded")}</h1>
        <button className="button" onClick={() => void refetch()}>
          {t("Try again")}
        </button>
      </main>
    );
  if (!data.authorized)
    return (
      <main className="auth-state">
        <h1>{t("Not available")}</h1>
        <p>{t("This area is for chapter administrators only.")}</p>
      </main>
    );
  if (data.needsMfa)
    return (
      <main className="page-main">
        <h1>{t("Administration")}</h1>
        <MfaGate onDone={() => void refresh()} />
      </main>
    );

  const stats = data.stats as unknown as Growth | null;
  const pending = data.members.filter((m) => m.status === "PENDING");
  const others = data.members.filter((m) => m.status !== "PENDING");

  function openReason(
    kind: "reject" | "revoke" | "suspend" | "reinstate",
    memberId: string,
    name: string,
  ) {
    setReasonText("");
    setDialog({ kind, memberId, name });
  }

  return (
    <main className="page-main">
      <span className="eyebrow">{t("ADMINISTRATION")}</span>
      <h1>{t("Membership overview")}</h1>
      <AdminWalkInLink />
      {notice && (
        <div className="notice" role="status">
          {t(notice)}
        </div>
      )}
      {stats && (
        <>
          <div className="admin-stats">
            {(
              [
                ["Registered", stats.registered],
                ["Verified", stats.verified],
                ["Active (60 days)", stats.active],
              ] as const
            ).map(([label, n]) => (
              <div className="panel" key={label}>
                <strong>{n}</strong>
                <p>
                  {t(label)} · {t("goal")} 1,000
                </p>
              </div>
            ))}
          </div>
          <div className="dashboard-grid" style={{ marginBottom: 25 }}>
            <section className="panel">
              <h2>{t("By chapter")}</h2>
              {stats.chapters.length === 0 ? (
                <p>{t("No registrations yet.")}</p>
              ) : (
                stats.chapters.map((c) => (
                  <p key={c.name}>
                    {c.name}: {c.verified} {t("verified")} / {c.registered} {t("registered")}
                  </p>
                ))
              )}
            </section>
            <section className="panel">
              <h2>{t("How members heard about us")}</h2>
              {stats.heard_via.length === 0 ? (
                <p>{t("No data yet.")}</p>
              ) : (
                stats.heard_via.map((h) => (
                  <p key={h.source}>
                    {h.source}: {h.members}
                  </p>
                ))
              )}
            </section>
          </div>
        </>
      )}

      <section className="panel" style={{ marginBottom: 25 }}>
        <h2>
          {t("Approval queue")} ({pending.length})
        </h2>
        {pending.length === 0 && <p>{t("Nothing waiting for review.")}</p>}
        {pending.map((m) => (
          <div className="admin-row" key={m.id}>
            <div>
              <h3>{m.full_name}</h3>
              <p>
                {m.chapters?.name} · {m.category} · {m.sex} · {m.phone} · {m.area_zone}
              </p>
              <p>{m.contact_checked_at ? t("Contact checked") : t("Contact not checked")}</p>
              {!m.contact_checked_at && (
                <label className="field">
                  {t("Contact check note (call/message confirmation)")}
                  <input
                    value={contactNote[m.id] ?? ""}
                    maxLength={500}
                    onChange={(e) => setContactNote((s) => ({ ...s, [m.id]: e.target.value }))}
                  />
                </label>
              )}
            </div>
            <div className="admin-row-actions">
              {!m.contact_checked_at && (
                <button
                  className="subtle-button"
                  disabled={run.isPending}
                  onClick={() => {
                    const note = (contactNote[m.id] ?? "").trim();
                    if (note.length < 3) {
                      setNotice("A contact-check note of at least 3 characters is required.");
                      return;
                    }
                    run.mutate(() => markChecked({ data: { memberId: m.id, note } }));
                  }}
                >
                  {t("Mark contact checked")}
                </button>
              )}
              <button
                className="button"
                disabled={run.isPending}
                onClick={() => {
                  if (!m.contact_checked_at) {
                    const note = (contactNote[m.id] ?? "").trim();
                    if (note.length < 3) {
                      setNotice(
                        "Contact check is required before approval, or enter an override reason (min 3 characters).",
                      );
                      return;
                    }
                    run.mutate(() => approve({ data: { memberId: m.id, overrideReason: note } }));
                    return;
                  }
                  run.mutate(() => approve({ data: { memberId: m.id, overrideReason: "" } }));
                }}
              >
                {t("Approve")}
              </button>
              <button
                className="subtle-button"
                disabled={run.isPending}
                onClick={() => openReason("reject", m.id, m.full_name)}
              >
                {t("Reject")}
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="panel" style={{ marginBottom: 25 }}>
        <h2>{t("Members")}</h2>
        {others.map((m) => {
          const c = m.membership_cards;
          return (
            <div className="admin-row" key={m.id}>
              <div>
                <h3>
                  {m.full_name} <span className="status-pill">{m.status}</span>
                </h3>
                <p>
                  {m.chapters?.name} · {m.category} · {m.phone}
                  {c ? ` · ${c.membership_id}${c.revoked_at ? " (revoked)" : ""}` : ""}
                  {m.paper_form_no ? ` · ${t("Form")} ${m.paper_form_no}` : ""}
                </p>
              </div>
              <div className="admin-row-actions">
                {m.status === "APPROVED" && (
                  <button
                    className="subtle-button"
                    disabled={run.isPending}
                    onClick={() => {
                      setFeeAmount("");
                      setFeeReceipt("");
                      setDialog({ kind: "fee", memberId: m.id, name: m.full_name });
                    }}
                  >
                    {t("Record fee")}
                  </button>
                )}
                {m.status === "APPROVED" && c && !c.revoked_at && (
                  <button
                    className="subtle-button"
                    disabled={run.isPending}
                    onClick={() => openReason("revoke", m.id, m.full_name)}
                  >
                    {t("Revoke card")}
                  </button>
                )}
                {(m.status === "APPROVED" || m.status === "SUSPENDED") && (
                  <button
                    className="subtle-button"
                    disabled={run.isPending}
                    onClick={() =>
                      openReason(
                        m.status === "APPROVED" ? "suspend" : "reinstate",
                        m.id,
                        m.full_name,
                      )
                    }
                  >
                    {t(m.status === "APPROVED" ? "Suspend member" : "Reinstate member")}
                  </button>
                )}
                <button
                  className="subtle-button"
                  disabled={run.isPending}
                  onClick={() => {
                    setReasonText("");
                    setTempPasswordShown("");
                    setDialog({ kind: "resetpw", memberId: m.id, name: m.full_name });
                  }}
                >
                  {t("Reset password")}
                </button>
              </div>
            </div>
          );
        })}
        <div className="card-actions">
          <button
            className="subtle-button"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            {t("Previous")}
          </button>
          <button
            className="subtle-button"
            disabled={data.members.length < 25}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("Next")}
          </button>
        </div>
      </section>

      <div className="dashboard-grid">
        <AdminRoleManagement chapters={data.chapters} />
        <AdminDeletionProcessing />
        <section className="panel">
          <h2>{t("Chapters")}</h2>
          {data.chapters.map((c) => (
            <div className="admin-row" key={c.id}>
              <div>
                <h3>{c.name}</h3>
                <p>
                  {c.region} · {t("Code")} {c.branch_code}
                </p>
              </div>
              <div className="admin-row-actions">
                <button
                  className="subtle-button"
                  disabled={run.isPending}
                  onClick={() => {
                    setChapterCode(c.branch_code);
                    setDialog({
                      kind: "chapter",
                      id: c.id,
                      name: c.name,
                      branch_code: c.branch_code,
                    });
                  }}
                >
                  {t("Edit code")}
                </button>
              </div>
            </div>
          ))}
        </section>
        <section className="panel">
          <h2>{t("Recent activity")}</h2>
          {data.logs.length === 0 ? (
            <p>{t("No activity yet.")}</p>
          ) : (
            data.logs.map((l) => (
              <p key={l.id}>
                {new Date(l.created_at).toLocaleString()} · {l.action}
              </p>
            ))
          )}
        </section>
      </div>

      {dialog && (
        <section className="panel" style={{ marginTop: 20 }} aria-label={t("Action")}>
          <h2>{t("Confirm action")}</h2>
          <p>
            <strong>{dialog.name}</strong>
          </p>

          {(dialog.kind === "reject" ||
            dialog.kind === "revoke" ||
            dialog.kind === "suspend" ||
            dialog.kind === "reinstate" ||
            dialog.kind === "resetpw") && (
            <label className="field">
              {t(
                dialog.kind === "reject"
                  ? "Reason for rejection (shown to the member):"
                  : dialog.kind === "revoke"
                    ? "Reason for revoking:"
                    : dialog.kind === "suspend"
                      ? "Reason for suspending:"
                      : dialog.kind === "reinstate"
                        ? "Reason for reinstating:"
                        : "Reason for password reset (audit log):",
              )}
              <input
                value={reasonText}
                maxLength={500}
                onChange={(e) => setReasonText(e.target.value)}
              />
            </label>
          )}
          {dialog.kind === "resetpw" && tempPasswordShown && (
            <div className="notice" role="status">
              <p>
                <strong>
                  {t("Temporary password (show this once, then give it to the member):")}
                </strong>
              </p>
              <p>
                <code>{tempPasswordShown}</code>
              </p>
              <p>
                {t(
                  "The member must change it after signing in. This password is not stored in plain text and will not be shown again.",
                )}
              </p>
            </div>
          )}

          {dialog.kind === "fee" && (
            <>
              <label className="field">
                {t("Fee amount received (SLE):")}
                <input
                  inputMode="decimal"
                  value={feeAmount}
                  onChange={(e) => setFeeAmount(e.target.value)}
                />
              </label>
              <label className="field">
                {t("Receipt number:")}
                <input
                  value={feeReceipt}
                  maxLength={100}
                  onChange={(e) => setFeeReceipt(e.target.value)}
                />
              </label>
            </>
          )}

          {dialog.kind === "chapter" && (
            <label className="field">
              {t("New branch code (2–8 capital letters or digits):")}
              <input
                value={chapterCode}
                maxLength={8}
                onChange={(e) => setChapterCode(e.target.value.toUpperCase())}
              />
            </label>
          )}

          <div className="card-actions">
            <button
              className="button"
              disabled={run.isPending}
              onClick={() => {
                if (dialog.kind === "fee") {
                  const amount = Number(feeAmount);
                  if (!feeReceipt.trim() || !Number.isFinite(amount) || amount < 0) {
                    setNotice("Enter a valid amount and receipt number.");
                    return;
                  }
                  run.mutate(() =>
                    fee({
                      data: { memberId: dialog.memberId, amount, receipt: feeReceipt.trim() },
                    }),
                  );
                  return;
                }
                if (dialog.kind === "chapter") {
                  const code = chapterCode.trim().toUpperCase();
                  if (!/^[A-Z0-9]{2,8}$/.test(code) || code === dialog.branch_code) {
                    setNotice("Enter a new valid branch code.");
                    return;
                  }
                  run.mutate(() => chapterFn({ data: { id: dialog.id, branch_code: code } }));
                  return;
                }
                const r = reasonText.trim();
                if (r.length < 3) {
                  setNotice("A reason of at least 3 characters is required.");
                  return;
                }
                if (dialog.kind === "resetpw") {
                  void (async () => {
                    try {
                      const res = (await resetPw({
                        data: { memberId: dialog.memberId, reason: r },
                      })) as any;
                      setTempPasswordShown(res.tempPassword);
                      setNotice("Temporary password created. Give it to the member.");
                    } catch (e) {
                      setNotice(e instanceof Error ? e.message : "Action failed.");
                    }
                  })();
                  return;
                }
                run.mutate(() =>
                  act({
                    data: {
                      memberId: dialog.memberId,
                      action: dialog.kind,
                      reason: r,
                    },
                  }),
                );
              }}
            >
              {t("Save")}
            </button>
            <button className="subtle-button" type="button" onClick={() => setDialog(null)}>
              {t("Cancel")}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
