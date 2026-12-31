/**
 * Client address used as a sign-in throttling key. Only the header set by the current host is
 * trustworthy: on Netlify a visitor can send their own cf-connecting-ip, and the reverse is
 * true on Cloudflare.
 */
export function clientIp(headers: Headers | undefined, onNetlify: boolean): string {
  if (onNetlify) return headers?.get("x-nf-client-connection-ip") || "unknown";
  return (
    headers?.get("cf-connecting-ip") ||
    headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers?.get("x-real-ip") ||
    "unknown"
  );
}
