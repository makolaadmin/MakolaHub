"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { ADMIN_DIVISION_KEYS, refreshDivisions } from "./division-server";
import { MAX_TRANSFER_LINES, type Transfer } from "./transfers";
import { loadTransfer } from "./transfers-server";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Transfers (ADR-119). The database checks inventory.adjust (with the authenticator code) where
 * the stock leaves, and every quantity; these shape the request and turn its answer into a sentence.
 */

export type TransferActionResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const reload = { ok: false, error: "Reload the page and try again." } as const;
const client = async () => (await requireWorkspace(ADMIN_DIVISION_KEYS)).context.client;

function refusal(message: string): TransferActionResult {
  const [code, ...rest] = message.split(": ");
  const detail = rest
    .join(": ")
    .replace(/^items: /, "")
    .trim();
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: "You don't have permission to do this here." };
    case "MAKOLA_NOT_FOUND":
      return { ok: false, error: "It is no longer there. Reload the page." };
    case "MAKOLA_INVALID_INPUT":
      return {
        ok: false,
        error: detail ? `${detail.charAt(0).toUpperCase()}${detail.slice(1)}.` : "Check the details.",
      };
    default:
      reportUnexpected("admin/transfer-actions", message);
      return { ok: false, error: "Something went wrong. Nothing was moved. Try again." };
  }
}

export interface TransferInput {
  readonly id: string;
  readonly fromOutletId: string;
  readonly toOutletId: string;
  readonly note: string;
  readonly lines: ReadonlyArray<{ readonly variantId: string; readonly quantity: number }>;
}

export async function transferStock(input: TransferInput): Promise<TransferActionResult> {
  if (!isId(input.id) || !isId(input.fromOutletId) || !isId(input.toOutletId)) return reload;
  if (!Array.isArray(input.lines) || input.lines.length > MAX_TRANSFER_LINES) return reload;
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 300) : "";
  const { error } = await (
    await client()
  ).rpc("transfer_stock", {
    p: {
      id: input.id,
      from_outlet_id: input.fromOutletId,
      to_outlet_id: input.toOutletId,
      ...(note ? { note } : {}),
      items: input.lines.map((l) => ({ variant_id: String(l.variantId), quantity: Number(l.quantity) })),
    },
  });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true };
}

export async function undoTransfer(id: string): Promise<TransferActionResult> {
  if (!isId(id)) return reload;
  const { error } = await (await client()).rpc("undo_transfer", { p: { id } });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true };
}

export async function openTransfer(id: string): Promise<Transfer | null> {
  return isId(id) ? loadTransfer(await client(), id) : null;
}
