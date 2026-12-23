import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Download, Printer, ArrowRight, ShieldCheck, WifiOff } from "lucide-react";

import logo from "@/assets/duah-jaabi-logo.webp.asset.json";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
import { dashboardOptions } from "@/lib/member.queries";
import { exportMyData, requestDeletion } from "@/lib/member-api.functions";
import {
  clearOfflineCard,
  readOfflineCard,
  saveOfflineCard,
  type OfflineCard,
} from "@/lib/card-cache";
import { downloadBlob } from "@/lib/files";
import { PageError, PageNotFound } from "@/components/route-feedback";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => pageHead("My membership", "Your Duah Jaabi membership and digital card."),
  component: Dashboard,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

type CardData = {
  name: string;
  chapter: string;
  category: string;
  membershipId: string;
  photoUrl: string | null;
  qr: string;
};

// Draws the card on a canvas on the device, so the PNG needs no network or server.
async function cardPng(card: CardData): Promise<Blob> {
  const w = 1012,
    h = 640;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#f6efe0";
  ctx.fillRect(0, 0, w, 120);
  ctx.fillStyle = "#1f4d3a";
  ctx.font = "bold 34px Arial";
  ctx.fillText("DUAH JAABI", 40, 62);
  ctx.font = "22px Arial";
  ctx.fillText("Unity • Culture • Progress", 40, 96);
  const load = (src: string) =>
    new Promise<HTMLImageElement | null>((res) => {
      const i = new Image();
      i.crossOrigin = "anonymous";
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = src;
    });
  const photo = card.photoUrl ? await load(card.photoUrl) : null;
  if (photo) ctx.drawImage(photo, 40, 170, 200, 250);
  else {
    ctx.fillStyle = "#e8e4d8";
    ctx.fillRect(40, 170, 200, 250);
  }
  ctx.fillStyle = "#111";
  ctx.font = "bold 44px Georgia";
  ctx.fillText(card.name.slice(0, 26), 280, 230);
  ctx.fillStyle = "#555";
  ctx.font = "28px Arial";
  ctx.fillText(card.category, 280, 280);
  ctx.fillText(card.chapter, 280, 322);
  ctx.fillStyle = "#1f4d3a";
  ctx.font = "bold 32px Arial";
  ctx.fillText(card.membershipId, 280, 380);
  const qr = await load(card.qr);
  if (qr) ctx.drawImage(qr, 760, 400, 220, 220);
  ctx.fillStyle = "#777";
  ctx.font = "20px Arial";
  ctx.fillText("Scan to verify membership", 40, 600);
  return new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("Card image failed"))), "image/png"),
  );
}

function Dashboard() {
  const { data, isLoading, isError } = useQuery(dashboardOptions);
  const queryClient = useQueryClient();
  const exportFn = useServerFn(exportMyData);
  const deleteFn = useServerFn(requestDeletion);
  const [qr, setQr] = useState("");
  const [message, setMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [online, setOnline] = useState(true);
  const [snapshot, setSnapshot] = useState<OfflineCard | null>(null);

  useEffect(() => {
    setSnapshot(readOfflineCard());
    setOnline(navigator.onLine);
    const on = () => setOnline(true),
      off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    const { profile, card, photoUrl, token } = data;
    if (profile.status === "APPROVED" && card && !card.revoked_at && token) {
      saveOfflineCard({
        name: profile.full_name,
        chapter: profile.chapters?.name ?? "",
        category: profile.category,
        membershipId: card.membership_id,
        photoUrl,
        token,
      });
      setSnapshot(readOfflineCard());
    } else {
      clearOfflineCard();
      setSnapshot(null);
    }
  }, [data]);

  const offlineFallback = !online && !data ? snapshot : null;
  const token = data?.token ?? offlineFallback?.token ?? null;
  useEffect(() => {
    if (!token) {
      setQr("");
      return;
    }
    let cancelled = false;
    void import("qrcode").then(({ default: QRCode }) =>
      QRCode.toDataURL(`${location.origin}/verify/${encodeURIComponent(token)}`, {
        margin: 1,
        width: 240,
        errorCorrectionLevel: "M",
      }).then((url) => {
        if (!cancelled) setQr(url);
      }),
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  const exporter = useMutation({
    mutationFn: () => exportFn(),
    onSuccess: (r) => {
      downloadBlob(
        new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }),
        "duah-jaabi-my-data.json",
      );
      setMessage("Your data has been downloaded.");
    },
    onError: () => setMessage("Your data could not be exported. Please try again."),
  });
  const deletion = useMutation({
    mutationFn: () => deleteFn(),
    onSuccess: () => {
      setMessage("Your deletion request has been sent to the administrators.");
      void queryClient.invalidateQueries({ queryKey: ["my-membership"] });
    },
    onError: () => setMessage("Your request could not be saved. Please try again."),
  });

  if (isLoading && (!offlineFallback || online))
    return (
      <main className="page-main" aria-label="Loading">
        <div className="skeleton" />
      </main>
    );
  if ((isError || !data) && !offlineFallback)
    return (
      <main className="auth-state">
        <h1>{t("Your membership could not be loaded")}</h1>
        <p>{t("Please check your connection and try again.")}</p>
        <button
          className="button"
          onClick={() => void queryClient.invalidateQueries({ queryKey: ["my-membership"] })}
        >
          {t("Try again")}
        </button>
      </main>
    );

  const profile = data?.profile;
  const card = data?.card;
  const photoUrl = data?.photoUrl ?? offlineFallback?.photoUrl ?? null;
  const revoked = !!card?.revoked_at;
  const active = !!profile && profile.status === "APPROVED" && !!card && !revoked;
  const display = profile
    ? {
        name: profile.full_name,
        chapter: profile.chapters?.name ?? "",
        category: profile.category,
        membershipId: card?.membership_id ?? "",
      }
    : offlineFallback!;
  const cardData: CardData | null = active || offlineFallback ? { ...display, photoUrl, qr } : null;
  const statusLabel = offlineFallback
    ? "SAVED CARD · VERIFY ONLINE"
    : revoked
      ? "CARD REVOKED"
      : profile?.status === "APPROVED"
        ? "ACTIVE"
        : profile?.status === "PENDING"
          ? "PENDING REVIEW"
          : profile?.status === "REJECTED"
            ? "CHANGES REQUESTED"
            : "REGISTRATION NOT SUBMITTED";

  return (
    <main className="page-main">
      <span className="eyebrow">{t("MY MEMBERSHIP")}</span>
      <h1>
        {t("Welcome")}
        {display.name ? `, ${display.name.split(" ")[0]}` : ""}
      </h1>
      <p className="page-intro">
        {t("Your membership status and digital card are below.")}{" "}
        <span className="status-pill">{t(statusLabel)}</span>
      </p>
      {!online && (
        <div className="notice" role="status">
          <WifiOff size={14} />{" "}
          {t(
            "You are offline. Show your saved card; a connection is needed to confirm it has not been revoked.",
          )}
        </div>
      )}
      <div className="dashboard-grid">
        <section>
          {cardData ? (
            <>
              <article className="card-real" aria-label="Membership card">
                <div className="card-real-top">
                  <img src={logo.url} alt="Duah Jaabi" />
                  <strong>{t("MEMBERSHIP CARD")}</strong>
                </div>
                <div className="card-real-body">
                  {photoUrl ? (
                    <img src={photoUrl} alt={`Photograph of ${display.name}`} />
                  ) : (
                    <div className="photo-thumb" aria-hidden="true" />
                  )}
                  <div>
                    <h3>{display.name}</h3>
                    <p>
                      {t(display.category)} {t("member")}
                    </p>
                    <b>{display.membershipId}</b>
                  </div>
                </div>
                <div className="card-real-bottom">
                  <div>
                    <span>{t("CHAPTER")}</span>
                    <br />
                    <strong>{display.chapter}</strong>
                  </div>
                  {qr && (
                    <img
                      src={qr}
                      alt="QR code to verify this membership"
                      data-verify-url={`${location.origin}/verify/${encodeURIComponent(token ?? "")}`}
                      width="75"
                      height="75"
                    />
                  )}
                </div>
              </article>
              <div className="card-actions">
                <button
                  className="button"
                  onClick={() =>
                    void cardPng(cardData)
                      .then((b) => downloadBlob(b, `duah-jaabi-card-${display.membershipId}.png`))
                      .catch(() => setMessage("The card image could not be created."))
                  }
                >
                  <Download size={14} /> {t("Download card (PNG)")}
                </button>
                <button className="subtle-button" onClick={() => window.print()}>
                  <Printer size={14} /> {t("Print card")}
                </button>
              </div>
            </>
          ) : (
            <div className="panel">
              <h2>
                {t(
                  revoked
                    ? "Your card has been revoked"
                    : profile?.status === "PENDING"
                      ? "Your registration is being reviewed"
                      : profile?.status === "REJECTED"
                        ? "Your chapter asked for changes"
                        : "Finish your registration",
                )}
              </h2>
              {profile?.status === "REJECTED" && profile.rejection_reason && (
                <div className="notice">{profile.rejection_reason}</div>
              )}
              <p>
                {t(
                  revoked
                    ? "Please contact your district chapter for more information."
                    : profile?.status === "PENDING"
                      ? "Your district chapter will review your details. Your card appears here once approved."
                      : "Complete the registration steps to receive your membership card.",
                )}
              </p>
              {(profile?.status === "DRAFT" || profile?.status === "REJECTED") && (
                <Link to="/register" search={{ step: 2 }} className="button">
                  {t("Continue registration")}
                  <ArrowRight size={16} />
                </Link>
              )}
            </div>
          )}
        </section>
        <aside className="panel">
          <h2>{t("Your information")}</h2>
          <p>{profile?.phone}</p>
          <p>
            {t(
              "Optional details such as family and next of kin are stored encrypted and are visible only to you and your chapter administrators.",
            )}
          </p>
          {profile?.status !== "DRAFT" && (
            <Link to="/profile" className="button">
              {t("Complete your profile")}
              <ArrowRight size={16} />
            </Link>
          )}
          <h2 style={{ marginTop: 28 }}>
            <ShieldCheck size={16} /> {t("Your data")}
          </h2>
          <div className="card-actions">
            <button
              className="subtle-button"
              disabled={exporter.isPending}
              onClick={() => exporter.mutate()}
            >
              {t("Download my data")}
            </button>
            {confirmDelete ? (
              <span className="card-actions">
                <span>{t("Request deletion of your membership data?")}</span>
                <button
                  className="subtle-button danger"
                  disabled={deletion.isPending}
                  onClick={() => deletion.mutate()}
                >
                  {t("Yes, request deletion")}
                </button>
                <button className="subtle-button" onClick={() => setConfirmDelete(false)}>
                  {t("Cancel")}
                </button>
              </span>
            ) : (
              <button className="subtle-button" disabled={deletion.isPending} onClick={() => setConfirmDelete(true)}>
                {t("Request deletion")}
              </button>
            )}
          </div>
          {message && (
            <div className="notice" role="status">
              {t(message)}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
