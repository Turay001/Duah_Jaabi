import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { ForcePasswordChange } from "@/components/force-password-change";
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { memberUser: data.user };
  },
  component: () => (
    <ForcePasswordChange>
      <Outlet />
    </ForcePasswordChange>
  ),
});
