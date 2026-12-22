import { summarizeCspReport } from "@/lib/security/csp-report";

/**
 * POST /api/csp-report on every host: browsers report what the CSP blocked
 * (ADR-077). One scrubbed log line per report (directive, blocked origin, page
 * path; never a query string or a full URL), so a broken page after a release
 * shows up in the logs. Nothing is stored.
 */
const MAX_BYTES = 16 * 1024;

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES) return new Response(null, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  for (const line of summarizeCspReport(body).slice(0, 10)) console.warn(`csp-violation ${line}`);
  return new Response(null, { status: 204 });
}
