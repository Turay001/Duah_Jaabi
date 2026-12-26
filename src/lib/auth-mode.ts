export type AuthMode = "password" | "sms_otp";

export function getAuthMode(): AuthMode {
  const v = String(import.meta.env["VITE_AUTH_MODE"] || "password").toLowerCase();
  return v === "sms_otp" ? "sms_otp" : "password";
}

export const authMode = getAuthMode();
