/**
 * Public-only snapshot of the member's card so it can be shown when the device
 * loses connectivity. Never stores phone numbers, private fields, encrypted
 * blobs, or verification results — revocation can only be checked online.
 */
export type OfflineCard = {
  name: string;
  chapter: string;
  category: string;
  membershipId: string;
  photoUrl: string | null;
  token: string;
  savedAt: string;
};

const KEY = "duah-jaabi:offline-card";

const str = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max;

export function saveOfflineCard(card: Omit<OfflineCard, "savedAt">): void {
  if (typeof window === "undefined") return;
  try {
    const clean: OfflineCard = {
      name: card.name.slice(0, 150),
      chapter: card.chapter.slice(0, 150),
      category: card.category.slice(0, 50),
      membershipId: card.membershipId.slice(0, 50),
      photoUrl: card.photoUrl ? card.photoUrl.slice(0, 1000) : null,
      token: card.token.slice(0, 150),
      savedAt: new Date().toISOString(),
    };
    if (!clean.name || !clean.membershipId || !clean.token) return;
    localStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    // Storage unavailable; the in-memory card still works while the tab is open.
  }
}

export function readOfflineCard(): OfflineCard | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<OfflineCard>;
    if (
      !str(v.name, 150) ||
      !str(v.chapter, 150) ||
      !str(v.category, 50) ||
      !str(v.membershipId, 50) ||
      !str(v.token, 150) ||
      !str(v.savedAt, 40) ||
      (v.photoUrl !== null && !str(v.photoUrl, 1000))
    ) {
      clearOfflineCard();
      return null;
    }
    return v as OfflineCard;
  } catch {
    clearOfflineCard();
    return null;
  }
}

export function clearOfflineCard(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
