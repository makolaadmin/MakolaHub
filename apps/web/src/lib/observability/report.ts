import { scrubText, sentryOptions } from "./sentry-options";

/**
 * An unexpected failure that an action turned into a generic "Something went wrong" (MAK-024).
 * It leaves one server log line (where, and the error's message with email addresses taken out)
 * and, when Sentry is on, an event, which passes through the same scrubbing as every other.
 * The person still sees the generic message. Never throws.
 */
export function reportUnexpected(scope: string, message: string | null | undefined): void {
  const text = scrubText(String(message ?? "unknown error")).slice(0, 300);
  console.error(`[makola] unexpected failure in ${scope}: ${text}`);
  if (!sentryOptions().enabled) return;
  void import("@sentry/nextjs")
    .then((Sentry) => Sentry.captureMessage(`Unexpected failure in ${scope}: ${text}`, "error"))
    .catch(() => undefined);
}
