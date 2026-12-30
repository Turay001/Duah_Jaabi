import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";
import { verificationOptions } from "@/lib/member.queries";

export const Route = createFileRoute("/verify/$token")({
  head: () => ({
    ...pageHead("Verify membership", "Check a Duah Jaabi membership card."),
    meta: [{ name: "robots", content: "noindex" }],
  }),
  loader: ({ context, params }) =>
    typeof navigator !== "undefined" && !navigator.onLine
      ? undefined
      : context.queryClient.ensureQueryData(verificationOptions(params.token)),
});
