// Official name (owner-confirmed): "Duah Jaabi". The paper form prints "Dua Jaabi" in places; do not rename the logo or transcribed paper-form text.
export const ORG_NAME = "Duah Jaabi";

export const association = {
  name: ORG_NAME,
  legalName: "",
  tagline: "Unity • Culture • Progress",
  target: 1000,
  consentVersion: "2026-12-v1",
};

export const declaration = `I declare that the information above is true and correct. I agree to abide by the constitution, rules and regulations of ${ORG_NAME}, to promote unity, culture and progress, and to pay my dues as required.`;

export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} | ${ORG_NAME}` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} | ${ORG_NAME}` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}

export const districts = [
  "Bombali",
  "Falaba",
  "Koinadugu",
  "Tonkolili",
  "Kambia",
  "Karene",
  "Port Loko",
  "Bo",
  "Bonthe",
  "Moyamba",
  "Pujehun",
  "Kailahun",
  "Kenema",
  "Kono",
  "Western Area Rural",
  "Western Area Urban",
];
