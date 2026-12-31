import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/client-ip";

describe("clientIp", () => {
  const headers = new Headers({
    "cf-connecting-ip": "192.0.2.1",
    "x-forwarded-for": "192.0.2.2, 192.0.2.3",
    "x-nf-client-connection-ip": "192.0.2.4",
  });

  it("uses only Netlify's header on Netlify", () => {
    expect(clientIp(headers, true)).toBe("192.0.2.4");
    expect(clientIp(new Headers({ "cf-connecting-ip": "192.0.2.1" }), true)).toBe("unknown");
  });

  it("ignores Netlify's header elsewhere", () => {
    expect(clientIp(headers, false)).toBe("192.0.2.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.2, 192.0.2.3" }), false)).toBe(
      "192.0.2.2",
    );
    expect(clientIp(undefined, false)).toBe("unknown");
  });
});
