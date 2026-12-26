import { describe, expect, it } from "vitest";
import {
  failureUpdate,
  throttleDecision,
  throttleKeys,
  type ThrottleRow,
} from "@/lib/auth-throttle-core";

describe("auth lockout / throttle", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");

  it("locks out an IP or phone after repeated login failures", () => {
    let row: ThrottleRow | null = null;
    for (let i = 0; i < 10; i++) {
      const update = failureUpdate(row, now, 900);
      row = { key: "login:phone:+23277000001", ...update };
      expect(throttleDecision(row, now, 10, 900, 900).allowed).toBe(i < 9);
    }
    const blocked = throttleDecision(row, now, 10, 900, 900);
    expect(blocked.allowed).toBe(false);
    expect(blocked.failCount).toBe(10);
    expect(new Date(blocked.blockedUntil!).getTime()).toBeGreaterThan(now.getTime());
    // Still blocked until the block expires, even if another attempt arrives.
    expect(throttleDecision(row, new Date(now.getTime() + 60_000), 10, 900, 900).allowed).toBe(
      false,
    );
    // Block lifts after expiry.
    expect(throttleDecision(row, new Date(now.getTime() + 901_000), 10, 900, 900).allowed).toBe(
      true,
    );
  });

  it("resets the failure window after it expires and caps daily registrations per IP", () => {
    const old: ThrottleRow = {
      key: "reg:ip:203.0.113.5",
      window_started_at: new Date(now.getTime() - 3601_000).toISOString(),
      fail_count: 10,
      blocked_until: null,
    };
    expect(throttleDecision(old, now, 10, 3600, 3600).allowed).toBe(true);
    expect(failureUpdate(old, now, 3600).fail_count).toBe(1);
    const atCap: ThrottleRow = { ...old, window_started_at: now.toISOString(), fail_count: 10 };
    expect(throttleDecision(atCap, now, 10, 3600, 3600).allowed).toBe(false);
  });

  it("keeps separate keys for IP and phone and distinct login vs registration limits", () => {
    const keys = throttleKeys("+23277000001", "203.0.113.5");
    expect(new Set(Object.values(keys)).size).toBe(4);
    expect(keys.loginPhone).toContain("+23277000001");
    expect(keys.registerIp).toContain("203.0.113.5");
  });
});
