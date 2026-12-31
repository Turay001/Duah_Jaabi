import { useCallback, useEffect, useRef, useState } from "react";
import { reportAppError } from "@/lib/error-reporting";

/**
 * Minimal data loader for public wizard screens. Avoids shipping react-query
 * to visitors who have not signed in; all errors are reported, never thrown
 * during SSR/hydration.
 */
export function useServerData<T>(enabled: boolean, fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [isPending, setIsPending] = useState(enabled);
  const [error, setError] = useState<Error | null>(null);
  const requestId = useRef(0);
  const requestPending = useRef(false);
  const refetch = useCallback(async () => {
    if (!enabled || requestPending.current) return;
    const id = ++requestId.current;
    requestPending.current = true;
    setIsPending(true);
    setError(null);
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        fetcher(),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error("The chapter service timed out. Please try again.")),
            10000,
          );
        }),
      ]);
      if (id === requestId.current) setData(result);
    } catch (error) {
      if (id === requestId.current) {
        const nextError =
          error instanceof Error ? error : new Error("The chapter service could not be loaded.");
        setError(nextError);
      }
      reportAppError(error, { boundary: "server_data" });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (id === requestId.current) {
        requestPending.current = false;
        setIsPending(false);
      }
    }
  }, [enabled, fetcher]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { data, isPending, error, refetch };
}
