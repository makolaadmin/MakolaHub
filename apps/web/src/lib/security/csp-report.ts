/**
 * Turns a browser CSP report into short log lines (ADR-077). Both formats are read:
 * the classic `{"csp-report": {...}}` body and the Reporting API's array of
 * `{type: "csp-violation", body: {...}}`. URLs are cut to their origin (blocked
 * resource) or path (page), so no token, email or query string reaches the logs.
 */

interface Violation {
  directive: string;
  blocked: string;
  page: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function originOf(value: string): string {
  if (!value) return "-";
  // Keywords the browser uses instead of a URL: inline, eval, data, blob, self.
  if (/^[a-z-]+$/i.test(value)) return value;
  try {
    return new URL(value).origin;
  } catch {
    return "-";
  }
}

function pathOf(value: string): string {
  try {
    return new URL(value).pathname.replace(/\/[A-Za-z0-9_-]{24,}(?=\/|$)/g, "/[token]");
  } catch {
    return "-";
  }
}

function one(raw: Record<string, unknown>): Violation {
  return {
    directive:
      // Directive names are letters and dashes: anything else (a newline that would forge
      // a log line) is dropped.
      text(raw["effective-directive"] ?? raw.effectiveDirective ?? raw["violated-directive"])
        .replace(/[^A-Za-z-]/g, "")
        .slice(0, 40) || "-",
    blocked: originOf(text(raw["blocked-uri"] ?? raw.blockedURL)),
    page: pathOf(text(raw["document-uri"] ?? raw.documentURL)),
  };
}

export function summarizeCspReport(body: unknown): string[] {
  const reports: Record<string, unknown>[] = [];
  if (Array.isArray(body)) {
    for (const entry of body) {
      if (entry && typeof entry === "object" && (entry as { type?: unknown }).type === "csp-violation") {
        const inner = (entry as { body?: unknown }).body;
        if (inner && typeof inner === "object") reports.push(inner as Record<string, unknown>);
      }
    }
  } else if (body && typeof body === "object") {
    const inner = (body as Record<string, unknown>)["csp-report"];
    if (inner && typeof inner === "object") reports.push(inner as Record<string, unknown>);
  }
  return reports.map((r) => {
    const v = one(r);
    return `directive=${v.directive} blocked=${v.blocked} page=${v.page}`;
  });
}
