import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useServerData } from "@/lib/use-server-data";

describe("useServerData", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns successful data and exposes a single result", async () => {
    const fetcher = vi.fn().mockResolvedValue(["chapter"]);
    const { result } = renderHook(() => useServerData(true, fetcher));

    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.data).toEqual(["chapter"]);
    expect(result.current.error).toBeNull();
  });

  it("turns a timeout into a retryable error", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(() => new Promise<string[]>(() => undefined));
    const { result } = renderHook(() => useServerData(true, fetcher));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });

    expect(result.current.isPending).toBe(false);
    expect(result.current.error?.message).toContain("timed out");
  });

  it("does not start a duplicate fetch while a request is pending", async () => {
    let resolve: ((value: string[]) => void) | undefined;
    const fetcher = vi.fn(
      () =>
        new Promise<string[]>((done) => {
          resolve = done;
        }),
    );
    const { result } = renderHook(() => useServerData(true, fetcher));

    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.refetch();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve?.(["chapter"]);
    });
  });
});
