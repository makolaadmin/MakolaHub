import "server-only";
import { cookies } from "next/headers";
import { makolaErrorCode } from "@makola/domain";
import { createSessionClient, type ApiClient } from "@makola/auth/server";
import { requireWorkspace, type StaffContext } from "@/lib/auth/staff";
import { payCodeImages } from "../pay-codes";
import type { PosCatalogue, PosRegisterInfo } from "./types";

/**
 * The POS on `pos.` (M2.7; ADR-013, ADR-031). A registered till holds its device
 * token in the HttpOnly `mk-device` cookie of the pos host (SameSite Strict);
 * the browser never sees it. Every cashier request sends it beside the staff
 * session, so the database records the till and refuses orders without one
 * where the location requires it. The cashier's own permissions decide the rest.
 */
export const TILL_COOKIE = "mk-device";

export async function tillToken(): Promise<string | null> {
  const value = (await cookies()).get(TILL_COOKIE)?.value ?? null;
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

/** The cashier's session client, carrying the till's token when there is one. */
export async function posClient(): Promise<ApiClient> {
  return createSessionClient("staff", { deviceToken: await tillToken() });
}

export type RegisterLoad =
  | {
      readonly kind: "ready";
      readonly info: PosRegisterInfo;
      readonly catalogue: PosCatalogue;
      readonly payCodes: Readonly<Record<string, string>>;
    }
  | { readonly kind: "till"; readonly info: PosRegisterInfo }
  | { readonly kind: "locked"; readonly info: PosRegisterInfo };

/**
 * The register at page load: the workspace check, then the till, the lock and
 * the catalogue. With `division`, the cashier must sell for that division (403 otherwise).
 */
export async function loadRegister(
  division: string | null = null,
): Promise<{ context: StaffContext; load: RegisterLoad }> {
  const { context } = await requireWorkspace("pos.register", { divisionCode: division });
  const client = await posClient();
  const { data, error } = await client.rpc("pos_register");
  if (error) throw new Error(`pos_register: ${error.message}`);
  const info = data as unknown as PosRegisterInfo;
  if (info.location?.terminal_required && info.terminal_state !== "active") {
    return { context, load: { kind: "till", info } };
  }
  if (info.locked || !info.location) return { context, load: { kind: "locked", info } };
  const [catalogue, codes] = await Promise.all([
    client.rpc("pos_catalogue", { p_location_id: info.location.id }),
    client.rpc("pay_codes", { p_location_id: info.location.id }),
  ]);
  // Without the codes the till still sells: the customer's screen then says the amount alone.
  if (codes.error) console.error(`pay_codes: ${codes.error.message}`);
  if (catalogue.error) {
    if (makolaErrorCode(catalogue.error.message) === "POS_LOCKED") return { context, load: { kind: "locked", info } };
    throw new Error(`pos_catalogue: ${catalogue.error.message}`);
  }
  return {
    context,
    load: {
      kind: "ready",
      info,
      catalogue: catalogue.data as unknown as PosCatalogue,
      payCodes: payCodeImages(codes.data),
    },
  };
}
