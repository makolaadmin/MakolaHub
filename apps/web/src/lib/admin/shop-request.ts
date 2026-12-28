import { makolaErrorCode } from "@makola/domain";
import type { StaffContext } from "../auth/staff";

type Client = Pick<StaffContext["client"], "rpc">;

/**
 * Asking the side that owns a row (ADR-157): the online Admin asks the shop to change an order
 * its server holds, and the shop asks the online system to pause its online orders. The two
 * meet every five seconds, so the answer usually comes while the person waits.
 */

/** Long enough for two rounds of the sync agent. */
const WAIT_MS = 12_000;
const EVERY_MS = 1_000;

export type Asked =
  { readonly state: "done" } | { readonly state: "refused"; readonly message: string } | { readonly state: "waiting" };

type OrderChange = readonly [kind: string, args: Record<string, unknown>];

/** The change to ask for in place of the order function the shop's order refused, or null. */
export function orderChange(fn: string, args: Record<string, unknown>): OrderChange | null {
  const version = args.p_expected_version;
  switch (fn) {
    case "transition_fulfillment":
      return ["transition", { to: args.p_to, version, reason: args.p_reason }];
    case "resolve_unknown_order":
      return ["resolve_unknown", { outcome: args.p_outcome, version }];
    case "remove_order_item":
      return ["remove_item", { item_id: args.p_item_id, quantity: args.p_quantity, reason: args.p_reason, version }];
    case "release_group_now":
      return ["release_now", { version }];
    case "update_group_pickup":
      return ["update_pickup", { version, scheduled_for: args.p_scheduled_for, phone: args.p_phone }];
    default:
      return null;
  }
}

/** Whether the refusal says that a shop's server holds the row, not the online system. */
export function heldByShop(message: string): boolean {
  return makolaErrorCode(message) === "NOT_OWNER" && !message.includes("the cloud");
}

/** Waits for the answer to a request this person made. */
export async function awaitAnswer(
  client: Client,
  requestId: string,
  options: { readonly waitMs?: number; readonly everyMs?: number } = {},
): Promise<Asked> {
  const until = Date.now() + (options.waitMs ?? WAIT_MS);
  for (;;) {
    const { data } = await client.rpc("site_request", { p_id: requestId });
    const answer = data as { answered?: boolean; ok?: boolean; error?: string | null } | null;
    if (answer?.answered) {
      return answer.ok ? { state: "done" } : { state: "refused", message: answer.error ?? "" };
    }
    if (Date.now() >= until) return { state: "waiting" };
    await new Promise((resolve) => setTimeout(resolve, options.everyMs ?? EVERY_MS));
  }
}
