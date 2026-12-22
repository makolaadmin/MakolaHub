import { NextResponse } from "next/server";
import { audienceForApp } from "@makola/auth";
import { getCurrentApp } from "@/lib/current-app";
import { getStaffContext } from "@/lib/auth/staff";

/**
 * GET /api/session/realtime-token on staff hosts (SECURITY §7.2): the current
 * access token, for a Realtime subscription in the page. The refresh token never
 * leaves the HttpOnly cookie. Same-origin fetches only: the caller must send
 * `x-makola-client: web`, a header a cross-origin page cannot add without a CORS
 * preflight that this app never approves (navigations and `<script>` tags cannot
 * add it at all). Browsers send `Sec-Fetch-Site` only on https (and localhost),
 * so it is checked when present, as a second guard.
 */
export async function GET(request: Request) {
  const headers = { "cache-control": "no-store" };
  if (audienceForApp(await getCurrentApp()) !== "staff") {
    return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  if (request.headers.get("x-makola-client") !== "web" || (fetchSite !== null && fetchSite !== "same-origin")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers });
  }
  const context = await getStaffContext();
  if (!context) return NextResponse.json({ error: "unauthenticated" }, { status: 401, headers });
  const { data } = await context.client.auth.getSession();
  if (!data.session) return NextResponse.json({ error: "unauthenticated" }, { status: 401, headers });
  return NextResponse.json(
    { access_token: data.session.access_token, expires_at: data.session.expires_at },
    { headers },
  );
}
