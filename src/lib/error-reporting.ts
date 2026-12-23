export function reportAppError(error: unknown, context: Record<string, unknown> = {}) {
  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";
  console.error("[app-error]", message, context, error);
}
