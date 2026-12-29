import { createLazyFileRoute, Link } from "@tanstack/react-router";
import { HeartHandshake, Globe2, MapPin, UsersRound, ArrowUpRight } from "lucide-react";
import { t } from "@/lib/i18n";

export const Route = createLazyFileRoute("/about")({
  component: About,
});

function About() {
  return (
    <main className="page-main">
      <span className="eyebrow">{t("ROOTED IN CULTURE. UNITED IN PURPOSE.")}</span>
      <h1>{t("A community worth belonging to.")}</h1>
      <p className="page-intro">
        {t(
          "Duah Jaabi brings the Fullah community in Sierra Leone together for development and transformation. Our shared commitment is simple: preserve our culture, support one another and make progress together.",
        )}
      </p>
      <div className="about-grid">
        {[
          {
            icon: HeartHandshake,
            title: "Our mission",
            text: "To foster unity, celebrate Fullah culture and support the development and transformation of our community.",
          },
          {
            icon: MapPin,
            title: "Our chapters",
            text: "Membership is organised through chapters across all 16 districts of Sierra Leone. Your chapter is your local connection to the association.",
          },
          {
            icon: UsersRound,
            title: "Our leadership",
            text: "Leadership names, responsibilities and official biographies will be published after confirmation by the association.",
          },
          {
            icon: Globe2,
            title: "Our place in the wider community",
            text: "The association’s official FPU positioning statement will be published once supplied and approved.",
          },
        ].map((x) => (
          <article className="panel" key={x.title}>
            <x.icon size={25} />
            <h2>{t(x.title)}</h2>
            <p>{t(x.text)}</p>
          </article>
        ))}
      </div>
      <Link to="/register" className="button" style={{ marginTop: 30 }}>
        {t("Become a member")}
        <ArrowUpRight size={17} />
      </Link>
    </main>
  );
}
