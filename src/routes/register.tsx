import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";

export const Route = createFileRoute("/register")({
  validateSearch: (s: Record<string, unknown>): { step?: number } => {
    const raw = typeof s["step"] === "string" ? Number(s["step"]) : s["step"];
    if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 6) {
      return { step: raw };
    }
    // Invalid/out-of-range step values fall back to step 1 (keeps SSR/client consistent).
    if (raw !== undefined) return { step: 1 };
    return {};
  },
  head: () =>
    pageHead(
      "Become a member",
      "Join Duah Jaabi in a few simple steps. Your chapter reviews your registration.",
    ),
});
