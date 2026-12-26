"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search, Users } from "lucide-react";
import { Badge } from "@makola/ui";
import {
  CUSTOMERS_PER_PAGE,
  customerKind,
  customerName,
  customerTypes,
  displayPhone,
  listHref,
  listType,
  SEARCH_MIN_LETTERS,
  searchLetters,
  type CustomerRow,
  type CustomerType,
} from "@/lib/admin/customers";
import { exportCustomers } from "@/lib/admin/customer-export-actions";
import { useAdminFlash } from "../AdminFlash";
import { EmptyList } from "../EmptyList";
import { Pager } from "../Pager";
import { PickBar, PickCell, PickHead, usePicks } from "../Picks";
import { saveCsv } from "../saveCsv";
import adminStyles from "../admin.module.css";
import styles from "./customers.module.css";

interface Props {
  rows: readonly CustomerRow[];
  query: string;
  blocked: boolean;
  type: CustomerType | null;
  page: number;
  total: number;
  timeZone: string;
  /** A manager ticks customers to export them (ADR-126). */
  canExport: boolean;
  /** Below manager: a search, never the whole list (owner decision D-9, I-2). */
  searchOnly: boolean;
  /** More matched than the 50 shown. */
  narrow: boolean;
}

/**
 * Every customer (FR-M-10): search by name, email or phone; Type and Blocked filters; 50 a page.
 * Below manager, a search of three letters or more and the first 50 matches.
 */
export function CustomersTable({
  rows,
  query,
  blocked,
  type,
  page,
  total,
  timeZone,
  canExport,
  searchOnly,
  narrow,
}: Props) {
  const router = useRouter();
  const [text, setText] = useState(query);
  const sent = useRef(query);
  const { flash, region } = useAdminFlash();
  const [exporting, startExport] = useTransition();
  const picks = usePicks(
    [query, blocked, type].join("|"),
    rows.map((row) => row.id),
  );
  const exportPicked = () =>
    startExport(async () => {
      const result = await exportCustomers({ query, blocked, type, ids: [...picks.ids] });
      if (!result.ok) return flash(result.error, "bad");
      saveCsv(result.csv, result.filename);
    });

  // The search runs on the server; wait for a pause in typing.
  useEffect(() => {
    const q = text.trim();
    if (q === sent.current) return;
    const timer = window.setTimeout(() => {
      sent.current = q;
      router.replace(listHref(q, blocked, 1, type));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text, blocked, type, router]);

  const date = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
  const filtered = Boolean(query) || blocked || type !== null;
  const tooShort = searchOnly && searchLetters(query) < SEARCH_MIN_LETTERS;

  return (
    <section className={`${adminStyles.productsCard} ${styles.list}`} aria-label="Customer list">
      {region}
      <PickBar picks={picks} label="Selected customers" pending={exporting} onExport={exportPicked}>
        <div className={adminStyles.toolbar} role="search" aria-label="Filter customers">
          <label className={adminStyles.filterSearch}>
            <Search aria-hidden="true" />
            <input
              type="search"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={80}
              placeholder="Search name, email or phone…"
              aria-label="Search customers"
            />
          </label>
          <span className={adminStyles.filterSelect}>
            <select
              value={type ?? "all"}
              aria-label="Type"
              onChange={(event) => router.push(listHref(text.trim(), blocked, 1, listType(event.target.value)))}
            >
              <option value="all">All types</option>
              {customerTypes.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          <span className={adminStyles.filterSelect}>
            <select
              value={blocked ? "blocked" : "all"}
              aria-label="Show"
              onChange={(event) => router.push(listHref(text.trim(), event.target.value === "blocked", 1, type))}
            >
              <option value="all">All customers</option>
              <option value="blocked">Blocked</option>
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
              router.push("/customers");
            }}
          >
            Clear
          </button>
        </div>
      </PickBar>

      {rows.length === 0 ? (
        <EmptyList icon={tooShort ? <Search /> : <Users />}>
          {tooShort
            ? `Type at least ${SEARCH_MIN_LETTERS} letters of a name, email or phone`
            : filtered
              ? "No customers match"
              : "No customers yet"}
        </EmptyList>
      ) : (
        <div className={styles.tableScroll}>
          <table className={`${adminStyles.table} ${styles.customersTable}`} aria-label="Customers">
            <thead>
              <tr>
                {canExport ? <PickHead picks={picks} /> : null}
                <th scope="col">Customer</th>
                <th scope="col">Email</th>
                <th scope="col">Phone</th>
                <th scope="col">Type</th>
                <th scope="col" className={styles.num}>
                  Orders
                </th>
                <th scope="col">Last order</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const href = `/customers/${row.id}`;
                return (
                  <tr
                    key={row.id}
                    data-chosen={picks.ids.has(row.id) || undefined}
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest("a, button")) return;
                      router.push(href);
                    }}
                  >
                    {canExport ? <PickCell picks={picks} id={row.id} name={customerName(row)} /> : null}
                    <td>
                      <Link className={`${styles.name} ${styles.clip}`} href={href} title={customerName(row)}>
                        {customerName(row)}
                      </Link>
                    </td>
                    <td>
                      <span className={`${styles.clip} ${styles.muted}`} title={row.email ?? undefined}>
                        {row.email ?? "—"}
                      </span>
                    </td>
                    <td className={`${styles.nowrap} ${styles.muted}`}>{displayPhone(row.phone) || "—"}</td>
                    <td className={styles.muted}>{customerKind(row)}</td>
                    <td className={styles.num}>{row.orders}</td>
                    <td className={`${styles.nowrap} ${styles.muted}`}>
                      {row.last_order_at ? date.format(new Date(row.last_order_at)) : "—"}
                    </td>
                    <td>{row.blocked ? <Badge tone="bad">Blocked</Badge> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pager
            page={page}
            size={CUSTOMERS_PER_PAGE}
            total={total}
            note={narrow ? "More match: type more to narrow the search" : undefined}
            hrefFor={(to) => listHref(query, blocked, to, type)}
          />
        </div>
      )}
    </section>
  );
}
