export type AuthMode = "email" | "sms_otp" | "password";

export function getAuthMode(): AuthMode {
  const v = String(import.meta.env["VITE_AUTH_MODE"] || "email").toLowerCase();
  if (v === "sms_otp" || v === "password" || v === "email") return v;
  return "email";
}

export const authMode = getAuthMode();
