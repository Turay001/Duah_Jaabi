import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => pageHead("My membership", "Your Duah Jaabi membership and digital card.")
});
