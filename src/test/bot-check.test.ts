import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BOT_CHECK_DISABLED_IN_PRODUCTION_MESSAGE,
  BOT_CHECK_FAILED_MESSAGE,
  BOT_CHECK_LOCAL_UNCONFIGURED_MESSAGE,
  BOT_CHECK_REQUIRED_MESSAGE,
  assertStartupHealth,
  botCheckConfig,
  verifyBotCheck,
  type EnvLike,
} from "@/lib/bot-check";

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), "utf8");

describe("bot check fail-closed", () => {
  it("refuses startup and auth when production has no Turnstile secret", async () => {
    const env: EnvLike = { NODE_ENV: "production" };
    expect(() => assertStartupHealth(env)).toThrow(BOT_CHECK_REQUIRED_MESSAGE);
    await expect(verifyBotCheck("any-token", env)).rejects.toThrow(BOT_CHECK_REQUIRED_MESSAGE);
  });

  it("refuses startup and auth when REQUIRE_BOT_CHECK=1 and secret missing", async () => {
    const env: EnvLike = { REQUIRE_BOT_CHECK: "1" };
    expect(() => assertStartupHealth(env)).toThrow(BOT_CHECK_REQUIRED_MESSAGE);
    await expect(verifyBotCheck("any-token", env)).rejects.toThrow(BOT_CHECK_REQUIRED_MESSAGE);
  });

  it("refuses to disable bot protection in production or required mode", async () => {
    const prod: EnvLike = {
      NODE_ENV: "production",
      TURNSTILE_DISABLED: "1",
      TURNSTILE_SECRET_KEY: "s",
    };
    const required: EnvLike = {
      REQUIRE_BOT_CHECK: "1",
      TURNSTILE_DISABLED: "1",
      TURNSTILE_SECRET_KEY: "s",
    };
    expect(() => assertStartupHealth(prod)).toThrow(BOT_CHECK_DISABLED_IN_PRODUCTION_MESSAGE);
    await expect(verifyBotCheck("t", required)).rejects.toThrow(
      BOT_CHECK_DISABLED_IN_PRODUCTION_MESSAGE,
    );
  });

  it("does not silently bypass in local dev when neither secret nor explicit disable is set", async () => {
    const env: EnvLike = { NODE_ENV: "development" };
    expect(botCheckConfig(env).required).toBe(false);
    await expect(verifyBotCheck("t", env)).rejects.toThrow(BOT_CHECK_LOCAL_UNCONFIGURED_MESSAGE);
  });

  it("allows explicit local bypass only outside production/required mode", async () => {
    const env: EnvLike = { NODE_ENV: "development", TURNSTILE_DISABLED: "1" };
    expect(() => assertStartupHealth(env)).not.toThrow();
    await expect(verifyBotCheck("", env)).resolves.toBeUndefined();
  });

  it("verifies a token with Cloudflare when configured", async () => {
    const env: EnvLike = { NODE_ENV: "production", TURNSTILE_SECRET_KEY: "secret-value" };
    expect(() => assertStartupHealth(env)).not.toThrow();
    const fetchMock = vi.fn(
      async (_url: string | URL | Request) => new Response(JSON.stringify({ success: true })),
    );
    await expect(
      verifyBotCheck("valid-token", env, fetchMock as typeof fetch),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    );
    await expect(verifyBotCheck("", env, fetchMock as typeof fetch)).rejects.toThrow(
      BOT_CHECK_FAILED_MESSAGE,
    );
    const failFetch = vi.fn(async () => new Response(JSON.stringify({ success: false })));
    await expect(verifyBotCheck("bad-token", env, failFetch as typeof fetch)).rejects.toThrow(
      BOT_CHECK_FAILED_MESSAGE,
    );
  });

  it("wires the check into registration, login and the startup health path", () => {
    const auth = read("src/lib/auth-api.functions.ts");
    expect(auth).toContain("await verifyBotCheck(data.turnstileToken);");
    expect(auth.match(/await verifyBotCheck\(data\.turnstileToken\);/g)?.length).toBeGreaterThanOrEqual(2);
    expect(read("src/server.ts")).toContain("assertStartupHealth()");
  });
});
