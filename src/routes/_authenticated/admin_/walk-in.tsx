import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";

export const Route = createFileRoute("/_authenticated/admin_/walk-in")({
  head: () => ({
    ...pageHead("Walk-in enrollment", "Record a paper membership form."),
    meta: [{ name: "robots", content: "noindex" }],
  })
});
