/**
 * Sentry settings shared by the browser and the server (ARCHITECTURE §9,
 * roadmap M1.9). Error reports must never carry customer or staff personal data,
 * session material or one-time secrets, so every event and breadcrumb passes
 * through `scrubEvent` / `scrubBreadcrumb` before it leaves the process:
 * - no cookies, request headers, request bodies or user objects;
 * - query strings and fragments removed from every URL (auth links carry
 *   `token_hash`; handoff and guest-tracking secrets must never be logged);
 * - long opaque path segments (tokens) and email addresses replaced.
 *
 * Sentry is off unless `NEXT_PUBLIC_SENTRY_DSN` is set, and always off in
 * development. A DSN is a public identifier, not a secret.
 */

const FILTERED = "[Filtered]";
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
/** Hex, base64url or UUID-free token segments of 24+ characters. */
const OPAQUE_SEGMENT = /^[A-Za-z0-9_-]{24,}$/;

/**
 * A run of digits with phone punctuation (spaces, dots, dashes, brackets, a leading +). It is a
 * phone number when it holds 10 to 15 digits, is not a date or time, and does not continue an
 * identifier (MAK-046).
 */
const PHONE_LIKE = /\+?\(?\d[\d\s().-]{7,}\d/g;
const DATE_LIKE = /\d{4}-\d{2}-\d{2}|\d{2}:\d{2}/;

export function scrubText(value: string): string {
  return value.replace(EMAIL, "[email]").replace(PHONE_LIKE, (run, offset: number, whole: string) => {
    // Part of an identifier, such as the order number MK-261226-5025: kept.
    if (offset > 0 && /[A-Za-z0-9_-]/.test(whole.charAt(offset - 1))) return run;
    const digits = run.replace(/\D/g, "").length;
    return digits >= 10 && digits <= 15 && !DATE_LIKE.test(run) ? "[phone]" : run;
  });
}

export function scrubUrl(value: string): string {
  const cut = value.search(/[?#]/);
  const base = cut === -1 ? value : value.slice(0, cut);
  const hadQuery = cut !== -1;
  const match = /^([a-z][a-z0-9+.-]*:\/\/[^/]*)?(.*)$/i.exec(base);
  const origin = match?.[1] ?? "";
  const path = (match?.[2] ?? "")
    .split("/")
    .map((segment) => (OPAQUE_SEGMENT.test(segment) ? FILTERED : segment))
    .join("/");
  return scrubText(`${origin}${path}`) + (hadQuery ? `?${FILTERED}` : "");
}

/** The parts of a Sentry event this scrubber touches (structural, SDK-version independent). */
interface ScrubbableEvent {
  message?: string;
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    headers?: unknown;
    data?: unknown;
    env?: unknown;
  };
  user?: unknown;
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: ScrubbableBreadcrumb[];
  transaction?: string;
}

interface ScrubbableBreadcrumb {
  message?: string;
  data?: Record<string, unknown>;
}

export function scrubBreadcrumb<T extends ScrubbableBreadcrumb>(crumb: T): T {
  if (crumb.message) crumb.message = scrubText(crumb.message);
  if (crumb.data) {
    for (const key of ["url", "to", "from"]) {
      const value = crumb.data[key];
      if (typeof value === "string") crumb.data[key] = scrubUrl(value);
    }
    delete crumb.data.body;
    delete crumb.data.request_body;
  }
  return crumb;
}

export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  if (event.request) {
    if (event.request.url) event.request.url = scrubUrl(event.request.url);
    delete event.request.query_string;
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.data;
    delete event.request.env;
  }
  delete event.user;
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubUrl(event.transaction);
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = scrubText(value.value);
  }
  for (const crumb of event.breadcrumbs ?? []) scrubBreadcrumb(crumb);
  // The SDK adds the request path (which can hold a guest tracking token) under
  // contexts, and callers can attach anything to extra and tags: none of it is sent.
  const extras = event as { contexts?: unknown; extra?: unknown; tags?: unknown };
  delete extras.contexts;
  delete extras.extra;
  delete extras.tags;
  return event;
}

export function sentryOptions() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;
  const environment = process.env.NEXT_PUBLIC_MAKOLA_APP_ENV;
  return {
    dsn,
    enabled: Boolean(dsn) && environment !== "development",
    environment,
    release: process.env.MAKOLA_BUILD_SHA || undefined,
    sendDefaultPii: false,
    // Errors only for now; performance tracing is a later, separate decision.
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
