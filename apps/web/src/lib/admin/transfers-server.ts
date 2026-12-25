import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { toTransfer, toTransferPage, type Transfer, type TransferPage, type TransferQuery } from "./transfers";

type Client = StaffContext["client"];

/** api.stock_transfers: those that left or came to the person's own outlets, newest first. */
export async function loadTransfers(client: Client, { q, from, page }: TransferQuery): Promise<TransferPage | null> {
  const { data, error } = await client.rpc("stock_transfers", {
    p: { page, ...(q ? { q } : {}), ...(from ? { from } : {}) },
  });
  return error ? null : toTransferPage(data as Record<string, unknown>);
}

export async function loadTransfer(client: Client, id: string): Promise<Transfer | null> {
  const { data, error } = await client.rpc("stock_transfer", { p_id: id });
  return error ? null : toTransfer(data as Record<string, unknown>);
}
