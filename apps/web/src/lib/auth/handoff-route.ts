import "server-only";
import { NextResponse } from "next/server";
import { getAppUrl, getWorkspace, isWorkspaceKey, readPublicEnv, workspaceHref } from "@makola/config";
import { isStaffOrigin } from "@makola/auth";
import { createSessionClient, getVerifiedClaims } from "@makola/auth/server";
import { joinStaffSessionFamily, mintStaffSession, redeemWorkspaceHandoff } from "@makola/database/admin";
import { currentStaffApp } from "./staff";

/**
 * POST /auth/handoff on a staff host (SECURITY §12.4): the target side of a
 * workspace switch. The secret arrives in the form body, from a staff origin
 * only. The database redeems it once; this host then gets its own host-only
 * session in the same family, and the browser goes to the workspace.
 */
export async function handleHandoff(request: Request): Promise<Response> {
  const app = await currentStaffApp();
  const noStore = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

  // Login CSRF: only our own staff hosts may hand a session over (never a customer
  // host, never a foreign site).
  if (!isStaffOrigin(request.headers.get("origin"), readPublicEnv())) {
    return new NextResponse("Refused: a workspace switch must start on a Makola staff site.", {
      status: 403,
      headers: { ...noStore, "content-type": "text/plain; charset=utf-8" },
    });
  }

  const failed = () =>
    NextResponse.redirect(getAppUrl(app, "/sign-in?handoff=failed"), { status: 303, headers: noStore });

  let secret: string;
  try {
    const value = (await request.formData()).get("secret");
    if (typeof value !== "string" || value.length > 128) return failed();
    secret = value;
  } catch {
    return failed();
  }

  try {
    const redeemed = await redeemWorkspaceHandoff(secret, app);
    if (!redeemed || !isWorkspaceKey(redeemed.workspaceKey)) return failed();

    // Replace whatever session this host had (another family, or another person
    // on a shared terminal).
    const client = await createSessionClient("staff");
    if (await getVerifiedClaims(client)) await client.auth.signOut({ scope: "local" }).catch(() => undefined);

    const minted = await mintStaffSession(redeemed.loginEmail);
    await joinStaffSessionFamily(minted.sessionId, redeemed.familyId, app);
    const { error } = await client.auth.setSession({
      access_token: minted.accessToken,
      refresh_token: minted.refreshToken,
    });
    if (error) return failed();

    const workspace = getWorkspace(redeemed.workspaceKey);
    const href = workspaceHref({
      key: redeemed.workspaceKey,
      path: workspace.path,
      division_code: (redeemed.divisionCode as "kitchen" | "store" | null) ?? null,
    });
    return NextResponse.redirect(getAppUrl(app, href), { status: 303, headers: noStore });
  } catch (error) {
    console.error("handoff failed", error);
    return failed();
  }
}
