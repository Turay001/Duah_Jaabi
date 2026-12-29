import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/config";

export const Route = createFileRoute("/about")({
  head: () =>
    pageHead(
      "About our association",
      "Our commitment to unity, culture, progress, development and transformation.",
    ),
});
