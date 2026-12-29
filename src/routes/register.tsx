import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";

export const Route = createFileRoute("/register")({
  validateSearch: (s: Record<string, unknown>): { step?: number } =>
    typeof s["step"] === "number" ? { step: s["step"] } : {},
  head: () =>
    pageHead(
      "Become a member",
      "Join Duah Jaabi in a few simple steps. Your chapter reviews your registration.",
    ),
});
