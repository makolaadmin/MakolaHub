"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ClipboardList, Plus, Search } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Badge, Button, Money } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import {
  dayText,
  ORDER_FILTERS,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  orderFilter,
  ORDERS_PER_PAGE,
  ordersHref,
  type OrderPage,
  type OrderQuery,
} from "@/lib/admin/purchase-orders";
import type { StockLevels } from "@/lib/admin/stock";
import type { SupplierChoice } from "@/lib/admin/suppliers";
import adminStyles from "../admin.module.css";
import { DivisionFilter } from "../DivisionFilter";
import { EmptyList } from "../EmptyList";
import { Pager } from "../Pager";
import supplierStyles from "../suppliers/suppliers.module.css";
import { OrderPanel } from "./OrderPanel";
import styles from "./orders.module.css";

/** Inventory → Purchase orders (ADR-115): what was asked of the suppliers, and what is still to come. */
export function OrdersView({
  list,
  query,
  divisions,
  stock,
  suppliers,
  timeZone,
  today,
}: {
  list: OrderPage;
  query: OrderQuery;
  /** Those whose stock the person sees. */
  divisions: readonly DivisionCode[];
  /** The divisions the person orders for, with their items. */
  stock: ReadonlyArray<{ division: DivisionCode; levels: StockLevels }>;
  suppliers: readonly SupplierChoice[];
  timeZone: string;
  today: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(query.q);
  const [adding, setAdding] = useState(false);
  const sent = useRef(query.q);
  const { q, status, show, page } = query;

  // The search runs on the server; wait for a pause in typing.
  useEffect(() => {
    const next = text.trim();
    if (next === sent.current) return;
    const timer = window.setTimeout(() => {
      sent.current = next;
      router.replace(ordersHref({ q: next, status, show }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text, status, show, router]);

  const both = divisions.length > 1;
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
  const filtered = Boolean(q) || status !== "all" || show !== "all";
  const { wide, narrow } = supplierStyles;

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Purchase orders</h1>
        {stock.length ? (
          <div className={adminStyles.headActions}>
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              New order
            </Button>
          </div>
        ) : null}
      </header>

      <section className={adminStyles.productsCard} aria-label="Purchase orders">
        <div className={adminStyles.toolbar} role="search" aria-label="Filter purchase orders">
          <label className={adminStyles.filterSearch}>
            <Search aria-hidden="true" />
            <input
              type="search"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={80}
              placeholder="Search number or supplier…"
              aria-label="Search purchase orders"
            />
          </label>
          <DivisionFilter
            divisions={divisions}
            all="All orders"
            value={show}
            onChange={(value) => router.push(ordersHref({ q: text, status, show: value }))}
          />
          <span className={adminStyles.filterSelect}>
            <select
              value={status}
              aria-label="Status"
              onChange={(event) => router.push(ordersHref({ q: text, status: orderFilter(event.target.value), show }))}
            >
              {ORDER_FILTERS.filter((f) => list.canOrder || f.value !== "draft").map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          <button
            type="button"
            className={adminStyles.filterButton}
            disabled={!filtered && !text}
            onClick={() => {
              setText("");
              sent.current = "";
              router.push(ordersHref({}));
            }}
          >
            Clear
          </button>
        </div>

        {list.rows.length === 0 ? (
          <EmptyList icon={<ClipboardList />}>{filtered ? "No orders match" : "No purchase orders yet"}</EmptyList>
        ) : (
          <div className={supplierStyles.scroll}>
            <table className={`${adminStyles.table} ${supplierStyles.rows}`} aria-label="Purchase orders">
              <colgroup>
                <col className={styles.colNumber} />
                <col />
                {both ? <col className={`${styles.colDivision} ${wide}`} /> : null}
                <col className={`${styles.colDay} ${narrow}`} />
                <col className={`${styles.colDay} ${wide}`} />
                <col className={`${styles.colItems} ${wide}`} />
                {list.seesCosts ? <col className={`${styles.colTotal} ${narrow}`} /> : null}
                <col className={styles.colStatus} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Supplier</th>
                  {both ? (
                    <th scope="col" className={wide}>
                      For
                    </th>
                  ) : null}
                  <th scope="col" className={narrow}>
                    Date
                  </th>
                  <th scope="col" className={wide}>
                    Wanted by
                  </th>
                  <th scope="col" className={wide}>
                    Items
                  </th>
                  {list.seesCosts ? (
                    <th scope="col" className={narrow}>
                      Total
                    </th>
                  ) : null}
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((o) => (
                  <tr key={o.id} onClick={() => router.push(`/purchase-orders/${o.id}`)}>
                    <td>
                      <Link
                        href={`/purchase-orders/${o.id}`}
                        className={supplierStyles.rowLink}
                        onClick={(event) => event.stopPropagation()}
                      >
                        {o.number}
                      </Link>
                    </td>
                    <td className={styles.whole}>
                      {o.supplier}
                      <span className={supplierStyles.phone}>{day.format(new Date(o.at))}</span>
                    </td>
                    {both ? (
                      <td className={`${adminStyles.muted} ${wide}`}>{DIVISION_WORDS[o.division].name}</td>
                    ) : null}
                    <td className={`${adminStyles.muted} ${narrow}`}>{day.format(new Date(o.at))}</td>
                    <td className={`${adminStyles.muted} ${wide}`}>{o.expectedOn ? dayText(o.expectedOn) : null}</td>
                    <td className={`${adminStyles.muted} ${wide}`}>{o.items}</td>
                    {list.seesCosts ? (
                      <td className={narrow}>{o.totalCents === null ? null : <Money cents={o.totalCents} />}</td>
                    ) : null}
                    <td>
                      <Badge tone={ORDER_STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          page={page}
          size={ORDERS_PER_PAGE}
          total={list.total}
          hrefFor={(to) => ordersHref({ q, status, show, page: to })}
        />
      </section>

      {adding ? (
        <OrderPanel
          stock={stock}
          suppliers={suppliers}
          today={today}
          onClose={() => setAdding(false)}
          // On its page it is printed, copied and marked as ordered.
          onSaved={(id) => router.push(`/purchase-orders/${id}`)}
        />
      ) : null}
    </>
  );
}
