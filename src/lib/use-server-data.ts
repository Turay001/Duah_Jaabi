import { useCallback, useEffect, useState } from "react";
import { reportAppError } from "@/lib/error-reporting";

/**
 * Minimal data loader for public wizard screens. Avoids shipping react-query
 * to visitors who have not signed in; all errors are reported, never thrown
 * during SSR/hydration.
 */
export function useServerData<T>(enabled: boolean, fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [isPending, setIsPending] = useState(enabled);
  const refetch = useCallback(async () => {
    if (!enabled) return;
    setIsPending(true);
    try {
      setData(await fetcher());
    } catch (error) {
      reportAppError(error, { boundary: "server_data" });
    } finally {
      setIsPending(false);
    }
  }, [enabled, fetcher]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { data, isPending, refetch };
}
