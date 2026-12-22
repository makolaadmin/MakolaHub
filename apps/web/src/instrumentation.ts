import type { Instrumentation } from "next";
import { sentryOptions } from "@/lib/observability/sentry-options";

/**
 * Runs once when a server instance starts. Node-only work lives in its own module
 * so the Edge bundle never sees it (Next.js instrumentation guide).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
    if (sentryOptions().enabled) {
      const Sentry = await import("@sentry/nextjs");
      Sentry.init(sentryOptions());
    }
  }
}

/** Server errors go to Sentry when it is enabled (scrubbed first, see sentry-options). */
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!sentryOptions().enabled) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
};
