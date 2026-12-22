import { sentryOptions } from "@/lib/observability/sentry-options";

/**
 * Browser error reporting (ARCHITECTURE §9). The Sentry SDK is loaded only when a
 * DSN is configured, so pages without it (and every local build) ship none of it.
 */
const options = sentryOptions();
if (options.enabled) {
  import("@sentry/nextjs").then((Sentry) => Sentry.init(options)).catch(() => undefined);
}
