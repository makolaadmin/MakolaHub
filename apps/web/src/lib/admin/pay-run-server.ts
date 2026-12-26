import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { toPayRun, type PayRun } from "./pay-run";

type Client = StaffContext["client"];

/** api.pay_run (ADR-134): refused for those who neither take deliveries in nor pay them. */
export async function loadPayRun(
  client: Client,
): Promise<{ ok: true; value: PayRun } | { ok: false; reason: "forbidden" | "failed" }> {
  const { data, error } = await client.rpc("pay_run");
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, value: toPayRun(data as Record<string, unknown>) };
}
