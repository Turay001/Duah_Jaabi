import { createFileRoute } from "@tanstack/react-router";
import {pageHead} from "@/lib/config";

export const Route = createFileRoute('/privacy')({
  head:()=>pageHead('Privacy policy — draft','Duah Jaabi privacy principles. Draft awaiting official approval.')
});
