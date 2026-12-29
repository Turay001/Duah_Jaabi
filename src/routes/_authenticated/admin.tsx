import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    ...pageHead("Administration", "Membership administration."),
    meta: [{ name: "robots", content: "noindex" }],
  })
});
