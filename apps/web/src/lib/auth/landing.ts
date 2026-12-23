import "server-only";
import { chooseLanding, getAppUrl, workspaceHref, type WorkspaceInstance } from "@makola/config";
import type { ApiClient } from "@makola/auth/server";
import { tillToken } from "@/lib/pos/session";
import { fetchWorkspaces, type StaffApp } from "./staff";

/**
 * Where to go after sign-in, MFA or a workspace choice (SECURITY §12.3). On this
 * host it is a redirect; on the other staff host it is a handoff: a single-use
 * secret that the browser POSTs to the target (never put in a URL).
 */

export interface HandoffPayload {
  /** The target's `/auth/handoff` URL. */
  readonly action: string;
  readonly secret: string;
  readonly label: string;
}

export type LandingResult =
  { readonly kind: "redirect"; readonly path: string } | { readonly kind: "handoff"; readonly handoff: HandoffPayload };

export async function landingAfterSignIn(
  client: ApiClient,
  app: StaffApp,
  next: string | null,
): Promise<LandingResult> {
  const decision = chooseLanding(await fetchWorkspaces(client), next, app === "pos" && (await tillToken()) !== null);
  switch (decision.kind) {
    case "next":
      return { kind: "redirect", path: decision.path };
    case "workspace":
      return openInstance(client, app, decision.instance);
    case "selector":
    case "none":
      return { kind: "redirect", path: "/workspaces" };
  }
}

export async function openInstance(
  client: ApiClient,
  app: StaffApp,
  instance: WorkspaceInstance,
): Promise<LandingResult> {
  if (instance.app === app) return { kind: "redirect", path: workspaceHref(instance) };
  const { data, error } = await client.rpc("create_workspace_handoff", {
    p_workspace_key: instance.key,
    p_division_id: instance.division_id ?? undefined,
    p_location_id: instance.location_id ?? undefined,
  });
  if (error || !data) return { kind: "redirect", path: "/workspaces?error=switch" };
  const handoff = data as { secret: string; target_app: StaffApp };
  return {
    kind: "handoff",
    handoff: { action: getAppUrl(handoff.target_app, "/auth/handoff"), secret: handoff.secret, label: instance.label },
  };
}
