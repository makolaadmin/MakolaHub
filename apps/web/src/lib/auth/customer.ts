import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { AppId } from "@makola/config";
import { createSessionClient, getVerifiedClaims, isStaffClaims, type ApiClient } from "@makola/auth/server";
import { getCurrentApp } from "@/lib/current-app";
import { requestPath } from "./request";

/**
 * Customer sessions on the main site, `kitchen.` and `store.` (ADR-040, ADR-051):
 * one HttpOnly cookie on the parent domain, so signing in on one customer site
 * signs in on all of them. A staff session is never accepted here.
 */

export type CustomerApp = "landing" | "kitchen" | "store";

export interface CustomerContext {
  readonly client: ApiClient;
  readonly userId: string;
  readonly email: string | null;
  readonly displayName: string | null;
}

export async function currentCustomerApp(): Promise<CustomerApp> {
  const app: AppId = await getCurrentApp();
  if (app !== "landing" && app !== "kitchen" && app !== "store") throw new Error(`not a customer app: ${app}`);
  return app;
}

export const getCustomer = cache(async (): Promise<CustomerContext | null> => {
  const client = await createSessionClient("customer");
  const claims = await getVerifiedClaims(client);
  if (!claims?.sub || isStaffClaims(claims)) return null;
  const { data } = await client
    .schema("public")
    .from("profiles")
    .select("display_name")
    .eq("id", claims.sub)
    .maybeSingle();
  return {
    client,
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    displayName: data?.display_name ?? null,
  };
});

export async function requireCustomer(): Promise<CustomerContext> {
  const customer = await getCustomer();
  if (!customer) redirect(`/sign-in?next=${encodeURIComponent(await requestPath())}`);
  return customer;
}
