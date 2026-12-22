import { NextResponse } from "next/server";
import { audienceForApp } from "@makola/auth";
import { getCurrentApp } from "@/lib/current-app";
import { getCustomer } from "@/lib/auth/customer";

/**
 * GET /api/me on the customer sites (SECURITY §7.2): the signed-in state for the
 * account panel of public pages, which stay cacheable because they never read
 * the session themselves. No tokens, ever.
 */
export async function GET() {
  const headers = { "cache-control": "no-store" };
  if (audienceForApp(await getCurrentApp()) !== "customer") {
    return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  }
  const customer = await getCustomer();
  return NextResponse.json(
    customer ? { signedIn: true, displayName: customer.displayName, email: customer.email } : { signedIn: false },
    { headers },
  );
}
