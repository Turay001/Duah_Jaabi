import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  UsersRound,
  HeartHandshake,
  Sprout,
  Globe2,
  Fingerprint,
  Check,
  MapPin,
} from "lucide-react";
import { MembershipPreview } from "@/components/membership-preview";
import { pageHead } from "@/lib/config";
import { t } from "@/lib/i18n";
export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "One community. A shared future.",
      "Join Duah Jaabi, a Fullah community association in Sierra Leone. Together for unity, culture and progress.",
    ),
  // Server-rendered member count: no TanStack Query or serverFn client proxy
  // on the initial Home shell; client-side navigations fetch it on demand.
  loader: async () => {
    try {
      if (import.meta.env.SSR) {
        const { publicMemberCount } = await import("@/lib/membership.server");
        return { count: await publicMemberCount() };
      }
      const { getPublicGrowth } = await import("@/lib/membership.functions");
      const result = (await getPublicGrowth()) as { count?: number | null } | undefined;
      return {
        count: typeof result?.count === "number" || result?.count === null ? result.count : null,
      };
    } catch {
      return { count: null };
    }
  },
  component: Home,
});

function Home() {
  const { count } = Route.useLoaderData();
  return (
    <main>
      <section className="home-hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="tiny-dot" />
            {t("UNITY IS WHERE WE BEGIN")}
          </span>
          <h1>
            {t("One community.")}
            <br />
            {t("A shared")} <span>{t("future.")}</span>
          </h1>
          <p className="hero-description">
            {t(
              "Connecting the Fullah community across Sierra Leone. Together, we preserve our culture, support one another, and create opportunities for generations to come.",
            )}
          </p>
          <div className="hero-buttons">
            <Link className="button" to="/register">
              {t("Become a member")}
              <ArrowUpRight size={19} />
            </Link>
            <Link className="text-button" to="/about">
              {t("Discover our story")}
              <ArrowRight size={18} />
            </Link>
          </div>
          <div className="hero-reassurance">
            <ShieldCheck size={16} />
            {t("A simple sign-up. A lifelong connection.")}
            <span>{" \u00b7 "}</span>
            {t("Your information stays private.")}
          </div>
        </div>
        <MembershipPreview />
      </section>
      <section className="growth-strip">
        <div className="growth-lead">
          <span className="growth-icon">
            <UsersRound size={23} />
          </span>
          <div>
            <span className="eyebrow">{t("OUR NEXT CHAPTER STARTS WITH YOU")}</span>
            <h2>{t("1,000 members. One united community.")}</h2>
          </div>
        </div>
        <div className="growth-progress">
          <div>
            <strong>
              {count === null ? "\u2014" : count.toLocaleString()}{" "}
              <span>{t("verified members")}</span>
            </strong>
            <span>
              {t("Our goal")} <b>1,000</b>
            </span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${Math.min(100, (count ?? 0) / 10)}%` }} />
          </div>
          <small>
            {t(
              count === null
                ? "Member count is temporarily unavailable."
                : "Every member brings us closer. Be part of the journey.",
            )}
          </small>
        </div>
        <Link to="/register" className="growth-link" aria-label={t("Join the community")}>
          <ArrowUpRight size={25} />
        </Link>
      </section>
      <section className="purpose-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">{t("OUR ROOTS. OUR RESPONSIBILITY.")}</span>
            <h2>
              {t("Stronger together,")}
              <br />
              <em>{t("in every way that matters.")}</em>
            </h2>
          </div>
          <p>
            {t(
              "Duah Jaabi is more than an association. It is a commitment to the development and transformation of our community \u2014 with culture at our heart and progress in our hands.",
            )}
          </p>
        </div>
        <div className="values-grid">
          {[
            {
              icon: Globe2,
              title: "Preserve our culture",
              text: "Keep our language, traditions and heritage alive. Share what makes us who we are with the next generation.",
              className: "culture",
              num: "01",
            },
            {
              icon: HeartHandshake,
              title: "Stand by each other",
              text: "Find belonging in a community that cares. Build meaningful connections and support one another through life.",
              className: "unity",
              num: "02",
            },
            {
              icon: Sprout,
              title: "Build a better tomorrow",
              text: "Bring your skills, ideas and energy. Together, we can open doors and create lasting change for our community.",
              className: "progress",
              num: "03",
            },
          ].map((v) => (
            <article className={"value-card " + v.className} key={v.title}>
              <div className="value-card-top">
                <span className="value-icon">
                  <v.icon size={25} strokeWidth={1.6} />
                </span>
                <span>{v.num}</span>
              </div>
              <h3>{t(v.title)}</h3>
              <p>{t(v.text)}</p>
              <span className="value-line" />
            </article>
          ))}
        </div>
      </section>
      <section className="steps-section">
        <div>
          <span className="eyebrow">{t("YOUR PLACE IN THE COMMUNITY")}</span>
          <h2>
            {t("A few small steps.")}
            <br />
            <em>{t("A meaningful beginning.")}</em>
          </h2>
          <p>
            {t(
              "Join from your phone, at your own pace. We keep things simple so everyone can take part.",
            )}
          </p>
          <Link className="text-button" to="/register">
            {t("Start your membership")}
            <ArrowRight size={18} />
          </Link>
        </div>
        <div className="steps-list">
          {[
            {
              icon: Fingerprint,
              title: "Tell us a little about yourself",
              text: "Verify your phone and share a few essential details.",
            },
            {
              icon: ShieldCheck,
              title: "Your chapter welcomes you",
              text: "Your local chapter reviews and approves your membership.",
            },
            {
              icon: Check,
              title: "Carry your community with you",
              text: "Receive your digital membership card and stay connected.",
            },
          ].map((s, i) => (
            <div className="step-row" key={s.title}>
              <span className="step-number">0{i + 1}</span>
              <div>
                <h3>{t(s.title)}</h3>
                <p>{t(s.text)}</p>
              </div>
              <s.icon size={22} />
            </div>
          ))}
        </div>
      </section>
      <section className="join-section">
        <div className="join-decoration">{"\u221e"}</div>
        <span className="eyebrow">{t("WHEREVER YOU ARE, YOU BELONG")}</span>
        <h2>{t("Our future has a place for you.")}</h2>
        <p>
          {t(
            "Ordinary, Youth, Women or Elder \u2014 every voice matters. Every member makes us stronger.",
          )}
        </p>
        <Link className="button light" to="/register">
          {t("Join Duah Jaabi")}
          <ArrowUpRight size={18} />
        </Link>
        <span className="join-location">
          <MapPin size={14} />
          {t("Across all 16 districts of Sierra Leone")}
        </span>
      </section>
    </main>
  );
}
