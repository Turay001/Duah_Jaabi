import { createLazyFileRoute } from "@tanstack/react-router";
import {PhoneLogin} from "@/components/phone-login";

export const Route = createLazyFileRoute('/login')({
  component:()=> <PhoneLogin/>
});
