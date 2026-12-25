import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import {
  PAYOUTS_PER_PAGE,
  REFUNDS_PER_PAGE,
  TRANSACTIONS_PER_PAGE,
  toFinanceOverview,
  toPayouts,
  toRefunds,
  toTransactions,
  type FinanceOverview,
  type Payouts,
  type PayoutsQuery,
  type Refunds,
  type RefundsQuery,
  type Transactions,
  type TransactionsQuery,
} from "./finance";

type Client = StaffContext["client"];
export type Loaded<T> = { ok: true; value: T } | { ok: false; reason: "forbidden" | "failed" };

/** The Payouts page (ADR-113): what waits to go to the bank, and the deposits. The database checks finance.manage. */
export async function loadPayouts(client: Client, query: PayoutsQuery): Promise<Loaded<Payouts>> {
  const { data, error } = await client.rpc("finance_payouts", {
    p: { method: query.method, page: query.page, per_page: PAYOUTS_PER_PAGE },
  });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, value: toPayouts(data) };
}

/** The Refunds page (ADR-114): every refund, online and at the counter. The database checks finance.manage. */
export async function loadRefunds(client: Client, query: RefundsQuery): Promise<Loaded<Refunds>> {
  const { data, error } = await client.rpc("finance_refunds", {
    p: { state: query.state, way: query.way, page: query.page, per_page: REFUNDS_PER_PAGE },
  });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, value: toRefunds(data) };
}

/** What a Transactions request sends: the filters, and the page or the whole range. */
export function transactionsParams(query: TransactionsQuery, all = false) {
  return {
    from: query.from,
    to: query.to,
    type: query.type,
    method: query.method,
    division: query.division,
    staff_id: query.staff,
    q: query.q || null,
    page: query.page,
    per_page: TRANSACTIONS_PER_PAGE,
    all,
  };
}

/** The Transactions page (ADR-116): every payment and refund of the days. The database checks finance.manage. */
export async function loadTransactions(client: Client, query: TransactionsQuery): Promise<Loaded<Transactions>> {
  const { data, error } = await client.rpc("finance_transactions", { p: transactionsParams(query) });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, value: toTransactions(data) };
}

/** The Overview (ADR-117): each figure from the page it links to. The database checks finance.manage. */
export async function loadFinanceOverview(client: Client): Promise<Loaded<FinanceOverview>> {
  const { data, error } = await client.rpc("finance_overview", { p: {} });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, value: toFinanceOverview(data) };
}
