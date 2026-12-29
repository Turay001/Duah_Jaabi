import { createLazyFileRoute, Outlet } from "@tanstack/react-router";
import { ForcePasswordChange } from "@/components/force-password-change";

export const Route = createLazyFileRoute("/_authenticated")({
  component: () => (
    <ForcePasswordChange>
      <Outlet />
    </ForcePasswordChange>
  )
});
