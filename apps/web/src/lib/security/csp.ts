import type { AppAudience } from "@makola/config";

/**
 * The Content-Security-Policy for one response (SECURITY §7.6, ADR-077). The proxy
 * builds it per request with a fresh nonce; Next.js reads the nonce from the request
 * header and puts it on its own scripts, so no page needs `'unsafe-inline'` for
 * scripts. `'strict-dynamic'` lets those scripts load the chunks and the few
 * third-party loaders we use (Stripe.js on the Pay page, Turnstile, Sentry) without
 * listing every file.
 *
 * Pure and unit-tested (csp.test.ts): the proxy passes everything it depends on.
 */

export interface CspInput {
  /** Base64 nonce, fresh for every request. */
  readonly nonce: string;
  /** Who the host serves: customer hosts (landing, kitchen., store.) or staff hosts (admin., pos.). */
  readonly audience: AppAudience;
  /** The request path, without the query string. */
  readonly pathname: string;
  /** `next dev`: React needs eval for its debugging aids, and the dev server uses a websocket. */
  readonly development: boolean;
  /** Production over HTTPS: upgrade any stray http:// subresource. */
  readonly https: boolean;
  /** NEXT_PUBLIC_SUPABASE_URL: product photos, and the KDS realtime socket. */
  readonly supabaseUrl: string | null;
  /** NEXT_PUBLIC_SENTRY_DSN, when browser error reporting is on. */
  readonly sentryDsn: string | null;
  /** Turnstile is configured (customer hosts only). */
  readonly turnstile: boolean;
  /** Continue with Google is on (customer hosts only): the sign-in form posts on to Supabase, then Google. */
  readonly googleSignIn: boolean;
  /** Customer sites, whose address links open Google's map in a window (LocationMap, ADR-106). */
  readonly maps: boolean;
  /** Origins of the staff applications: the workspace handoff posts a form to the other staff host. */
  readonly staffOrigins: readonly string[];
}

/** The Pay page (ADR-074), the only page that loads Stripe. */
const PAY_PATH = /^\/orders\/[^/]+\/pay\/?$/;

/**
 * A room check (ADR-128) and the stock tablet (ADR-156), the only pages that compile
 * WebAssembly: the reader for browsers without one of their own (iPhone Safari). A policy stays with the page
 * first opened, so links into this page load it in full (RoomChecksView).
 */
const READER_PATH = /^\/(assets\/checks\/[^/]+|tablet)\/?$/;

const STRIPE = {
  script: ["https://js.stripe.com"],
  frame: ["https://js.stripe.com", "https://hooks.stripe.com"],
  connect: ["https://api.stripe.com"],
  img: ["https://*.stripe.com"],
};

const TURNSTILE = "https://challenges.cloudflare.com";
const GOOGLE_MAPS = "https://www.google.com";
const GOOGLE_ACCOUNTS = "https://accounts.google.com";

function origin(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Sentry's ingest host from a DSN (`https://key@o1.ingest.us.sentry.io/123` → `https://o1.ingest.us.sentry.io`). */
export function sentryIngestOrigin(dsn: string | null): string | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export function buildCsp(input: CspInput): string {
  const supabase = origin(input.supabaseUrl);
  const supabaseSocket = supabase ? supabase.replace(/^http/, "ws") : null;
  const sentry = sentryIngestOrigin(input.sentryDsn);
  const customer = input.audience === "customer";
  const pay = customer && PAY_PATH.test(input.pathname);
  const turnstile = customer && input.turnstile;
  const wasm = !customer && READER_PATH.test(input.pathname);

  const list = (...values: (string | null | false | undefined)[]) =>
    [...new Set(values.filter((v): v is string => Boolean(v)))].join(" ");

  const directives: [string, string][] = [
    ["default-src", "'self'"],
    [
      "script-src",
      list(
        "'self'",
        `'nonce-${input.nonce}'`,
        "'strict-dynamic'",
        // Ignored by browsers that understand 'strict-dynamic'; a fallback for older ones.
        ...(pay ? STRIPE.script : []),
        turnstile && TURNSTILE,
        // Compiling WebAssembly only; JavaScript eval stays off.
        wasm && "'wasm-unsafe-eval'",
        input.development && "'unsafe-eval'",
      ),
    ],
    // Inline style attributes come from React and from Stripe's and Next's own markup.
    // Styles cannot run code; a nonce here would switch 'unsafe-inline' off.
    ["style-src", "'self' 'unsafe-inline'"],
    ["img-src", list("'self'", "data:", "blob:", supabase, ...(pay ? STRIPE.img : []))],
    ["font-src", "'self'"],
    ["media-src", "'self'"],
    [
      "connect-src",
      list(
        "'self'",
        supabase,
        supabaseSocket,
        sentry,
        ...(pay ? STRIPE.connect : []),
        turnstile && TURNSTILE,
        input.development && "ws:",
      ),
    ],
    ["frame-src", list(...(pay ? STRIPE.frame : []), turnstile && TURNSTILE, input.maps && GOOGLE_MAPS) || "'none'"],
    ["worker-src", "'self' blob:"],
    ["manifest-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'none'"],
    [
      "form-action",
      customer
        ? list("'self'", input.googleSignIn && supabase, input.googleSignIn && GOOGLE_ACCOUNTS)
        : list("'self'", ...input.staffOrigins),
    ],
    ["frame-ancestors", "'none'"],
  ];

  const policy = directives.map(([name, value]) => `${name} ${value}`);
  if (input.https) policy.push("upgrade-insecure-requests");
  policy.push("report-uri /api/csp-report");
  return policy.join("; ");
}

/** A random 128-bit nonce, base64 (Web Crypto, so it runs in the proxy's runtime). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
