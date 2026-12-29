import { createFileRoute } from "@tanstack/react-router";
import {pageHead} from "@/lib/config";

export const Route = createFileRoute('/login')({
  head:()=>pageHead('Member sign in','Sign in to Duah Jaabi securely with your phone number.')
});
