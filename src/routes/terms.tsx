import { createFileRoute } from "@tanstack/react-router";
import {pageHead,declaration} from "@/lib/config";

export const Route = createFileRoute('/terms')({
  head:()=>pageHead('Terms of membership — draft','Duah Jaabi membership declaration and draft terms.')
});
