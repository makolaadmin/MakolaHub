import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@makola/config";

/**
 * The checkout, order and tracking pages moved to the main site (ADR-057). Their old
 * addresses on kitchen. and store. lead there, so links in emails and open tabs work.
 */
export function movedToMainSite(request: NextRequest): NextResponse {
  // The proxy sets the path the browser asked for; getAppUrl accepts only a path on that host.
  const path = request.headers.get("x-makola-path") ?? "/checkout";
  return NextResponse.redirect(getAppUrl("landing", path), 307);
}
