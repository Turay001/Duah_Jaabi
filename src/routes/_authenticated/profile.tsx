import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";
import { chapterOptions, dashboardOptions } from "@/lib/member.queries";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () =>
    pageHead(
      "Complete your profile",
      "Optional details. Share only what you are comfortable with.",
    ),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(dashboardOptions),
      context.queryClient.ensureQueryData(chapterOptions),
    ]),
});
