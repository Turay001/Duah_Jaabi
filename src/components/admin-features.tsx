// UI for Lovable database capabilities requested in docs/lovable-schema-requests.md.
// Everything here is gated behind feature flags that are off until migrations land.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { t } from "@/lib/i18n";
import { features } from "@/lib/feature-flags";
import { supabase } from "@/integrations/supabase/client";

type RpcResult = { error: { message: string } | null };

function callRpc(name: string, args: Record<string, unknown>): Promise<RpcResult> {
  return (
    supabase as unknown as {
      rpc: (fn: string, params: Record<string, unknown>) => Promise<RpcResult>;
    }
  ).rpc(name, args);
}

export function AdminRoleManagement({ chapters }: { chapters: { id: string; name: string }[] }) {
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<"district_admin" | "super_admin" | "member">("district_admin");
  const [chapterId, setChapterId] = useState("");
  const [message, setMessage] = useState("");
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (grant: boolean) =>
      callRpc("set_user_role", {
        target_id: userId.trim(),
        role,
        chapter_id: role === "super_admin" || role === "member" ? null : chapterId || null,
        grant,
      }),
    onSuccess: (res) => {
      setMessage(res.error ? res.error.message : t("Saved."));
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    },
    onError: () => setMessage(t("Action failed.")),
  });

  if (!features.roleManagement) return null;
  return (
    <section className="panel">
      <h2>{t("Administrator roles")}</h2>
      <label className="field">
        {t("Member ID")}
        <input value={userId} onChange={(e) => setUserId(e.target.value)} maxLength={36} />
      </label>
      <label className="field">
        {t("Role")}
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as typeof role)}
          className="form-select"
        >
          <option value="district_admin">district_admin</option>
          <option value="super_admin">super_admin</option>
          <option value="member">member</option>
        </select>
      </label>
      {role === "district_admin" && (
        <label className="field">
          {t("District chapter")}
          <select
            value={chapterId}
            onChange={(e) => setChapterId(e.target.value)}
            className="form-select"
          >
            <option value="">{t("Choose an option")}</option>
            {chapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="card-actions">
        <button
          className="button"
          disabled={mutation.isPending || !userId.trim()}
          onClick={() => mutation.mutate(true)}
        >
          {t("Grant role")}
        </button>
        <button
          className="subtle-button"
          disabled={mutation.isPending || !userId.trim()}
          onClick={() => mutation.mutate(false)}
        >
          {t("Revoke role")}
        </button>
      </div>
      {message && <p className="notice">{message}</p>}
    </section>
  );
}

export function AdminDeletionProcessing() {
  const [message, setMessage] = useState("");
  const queryClient = useQueryClient();
  const requests = useQuery({
    queryKey: ["deletion-requests"],
    enabled: features.deletionProcessing,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("deletion_requests")
        .select("id,member_id,created_at");
      if (error) throw new Error(error.message);
      return data;
    },
  });
  const mutation = useMutation({
    mutationFn: (memberId: string) => callRpc("process_deletion_request", { member_id: memberId }),
    onSuccess: (res) => {
      setMessage(res.error ? res.error.message : t("Saved."));
      void queryClient.invalidateQueries({ queryKey: ["deletion-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    },
    onError: () => setMessage(t("Action failed.")),
  });

  if (!features.deletionProcessing) return null;
  return (
    <section className="panel">
      <h2>{t("Deletion requests")}</h2>
      {requests.isError || !requests.data?.length ? (
        <p>{t("No data yet.")}</p>
      ) : (
        requests.data.map((r) => (
          <div className="admin-row" key={r.id}>
            <div>
              <p>{r.member_id}</p>
            </div>
            <button
              className="subtle-button"
              disabled={mutation.isPending}
              onClick={() => {
                if (confirm(t("Permanently delete this member's data?")))
                  mutation.mutate(r.member_id);
              }}
            >
              {t("Process deletion")}
            </button>
          </div>
        ))
      )}
      {message && <p className="notice">{message}</p>}
    </section>
  );
}
