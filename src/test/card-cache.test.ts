import { beforeEach, describe, expect, it } from "vitest";
import { clearOfflineCard, readOfflineCard, saveOfflineCard } from "@/lib/card-cache";

const sample = {
  name: "Aminah Bah",
  chapter: "Western Area Urban",
  category: "Ordinary",
  membershipId: "DJ-WAU-26-0001",
  photoUrl: "https://example.test/photo.webp",
  token: "card-token-123",
};

describe("offline card cache", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("stores and reads a public card snapshot", () => {
    saveOfflineCard(sample);
    const stored = readOfflineCard();
    expect(stored).toMatchObject(sample);
    expect(stored?.savedAt).toBeTruthy();
  });

  it("never stores private or phone fields", () => {
    saveOfflineCard({ ...sample, phone: "+23276000000" } as typeof sample & { phone: string });
    const raw = localStorage.getItem("duah-jaabi:offline-card") ?? "";
    expect(raw).not.toContain("+23276000000");
    expect(raw).not.toContain("tribe");
    expect(raw).not.toContain("private_encrypted");
  });

  it("rejects corrupted or oversized snapshots", () => {
    localStorage.setItem("duah-jaabi:offline-card", "{not-json");
    expect(readOfflineCard()).toBeNull();
    expect(localStorage.getItem("duah-jaabi:offline-card")).toBeNull();

    saveOfflineCard(sample);
    const parsed = JSON.parse(localStorage.getItem("duah-jaabi:offline-card")!);
    parsed.secret = "should-be-dropped";
    localStorage.setItem("duah-jaabi:offline-card", JSON.stringify(parsed));
    expect(readOfflineCard()).toMatchObject(sample);
    expect(readOfflineCard()?.savedAt).toBeTruthy();
  });

  it("clears the snapshot", () => {
    saveOfflineCard(sample);
    clearOfflineCard();
    expect(readOfflineCard()).toBeNull();
  });
});
