"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, ChevronDown, Plus, Search } from "lucide-react";
import { Badge, Button, Money } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import type { StockLevels } from "@/lib/admin/stock";
import { openTransfer } from "@/lib/admin/transfer-actions";
import {
  itemsLabel,
  routeLabel,
  transferFrom,
  TRANSFERS_PER_PAGE,
  transfersHref,
  type TransferPage,
  type TransferQuery,
  type TransferRow,
} from "@/lib/admin/transfers";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { Pager } from "../Pager";
import supplierStyles from "../suppliers/suppliers.module.css";
import { usePreload } from "../usePreload";
import { TransferForm } from "./TransferForm";
import { TransferPanel } from "./TransferPanel";
import styles from "./transfers.module.css";

const SIDES = ["store", "kitchen"] as const;

/** Inventory → Transfers (ADR-119): what the Kitchen took from the Store's shelf, and the other way round. */
export function TransfersView({
  list,
  query,
  stock,
  timeZone,
}: {
  list: TransferPage;
  query: TransferQuery;
  /** The items at each outlet the person may move stock from. */
  stock: readonly StockLevels[];
  timeZone: string;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [text, setText] = useState(query.q);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<TransferRow | null>(null);
  const sent = useRef(query.q);
  const { q, from, page } = query;

  // A transfer starts loading when the pointer rests on its row, so its panel usually opens filled.
  const preload = usePreload(openTransfer, Boolean, list);

  // The search runs on the server; wait for a pause in typing.
  useEffect(() => {
    const next = text.trim();
    if (next === sent.current) return;
    const timer = window.setTimeout(() => {
      sent.current = next;
      router.replace(transfersHref({ q: next, from }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text, from, router]);

  // From the Store first: what the Kitchen takes off its shelf is the usual one.
  const routes = list.routes
    .filter((r) => stock.some((s) => s.outletId === r.fromOutletId))
    .sort((a, b) => SIDES.indexOf(a.from) - SIDES.indexOf(b.from));
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
  const filtered = Boolean(q) || from !== null;
  const { wide, narrow } = supplierStyles;

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Transfers</h1>
        {routes.length ? (
          <div className={adminStyles.headActions}>
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              New transfer
            </Button>
          </div>
        ) : null}
      </header>

      <section className={adminStyles.productsCard} aria-label="Transfers">
        <div className={adminStyles.toolbar} role="search" aria-label="Filter transfers">
          <label className={adminStyles.filterSearch}>
            <Search aria-hidden="true" />
            <input
              type="search"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={80}
              placeholder="Search items…"
              aria-label="Search transfers"
            />
          </label>
          <span className={adminStyles.filterSelect}>
            <select
              value={from ?? "all"}
              aria-label="Direction"
              onChange={(event) => router.push(transfersHref({ q: text, from: transferFrom(event.target.value) }))}
            >
              <option value="all">All transfers</option>
              {SIDES.map((d) => (
                <option key={d} value={d}>
                  From the {DIVISION_WORDS[d].name}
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
              router.push(transfersHref({}));
            }}
          >
            Clear
          </button>
        </div>

        {list.rows.length === 0 ? (
          <EmptyList icon={<ArrowLeftRight />}>{filtered ? "No transfers match" : "No transfers yet"}</EmptyList>
        ) : (
          <div className={supplierStyles.scroll}>
            <table className={`${adminStyles.table} ${supplierStyles.rows}`} aria-label="Transfers">
              <colgroup>
                <col />
                <col className={styles.colRoute} />
                <col className={`${styles.colWho} ${wide}`} />
                <col className={`${styles.colDay} ${narrow}`} />
                {list.seesCosts ? <col className={`${styles.colCost} ${narrow}`} /> : null}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Items</th>
                  <th scope="col">Moved</th>
                  <th scope="col" className={wide}>
                    By
                  </th>
                  <th scope="col" className={narrow}>
                    Date
                  </th>
                  {list.seesCosts ? (
                    <th scope="col" className={narrow}>
                      Cost
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {list.rows.map((t) => (
                  <tr key={t.id} onClick={() => setOpen(t)} {...preload.row(t.id)}>
                    <td>
                      <span className={styles.items}>
                        <button
                          type="button"
                          className={styles.open}
                          {...preload.focus(t.id)}
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpen(t);
                          }}
                        >
                          {itemsLabel(t)}
                        </button>
                        {t.undone ? <Badge tone="neutral">Undone</Badge> : null}
                      </span>
                      <span className={supplierStyles.phone}>{day.format(new Date(t.at))}</span>
                    </td>
                    <td className={adminStyles.muted}>{routeLabel(t)}</td>
                    <td className={`${adminStyles.muted} ${wide}`}>{t.who}</td>
                    <td className={`${adminStyles.muted} ${narrow}`}>{day.format(new Date(t.at))}</td>
                    {list.seesCosts ? (
                      <td className={narrow}>
                        {t.totalCents === null || t.undone ? null : <Money cents={t.totalCents} />}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          page={page}
          size={TRANSFERS_PER_PAGE}
          total={list.total}
          hrefFor={(to) => transfersHref({ q, from, page: to })}
        />
      </section>

      {adding ? (
        <TransferForm
          routes={routes}
          stock={stock}
          onClose={() => setAdding(false)}
          onSaved={(message) => {
            setAdding(false);
            flash(message);
            router.refresh();
          }}
        />
      ) : null}
      {open ? (
        <TransferPanel
          key={open.id}
          row={open}
          load={preload.load}
          timeZone={timeZone}
          onClose={() => setOpen(null)}
          onUndone={() => {
            setOpen(null);
            flash("Transfer undone. The stock is back.");
            router.refresh();
          }}
        />
      ) : null}
      {region}
    </>
  );
}
