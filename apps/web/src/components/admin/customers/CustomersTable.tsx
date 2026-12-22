"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search, Users } from "lucide-react";
import { Badge } from "@makola/ui";
import {
  customerKind,
  customerName,
  customerTypes,
  displayPhone,
  listHref,
  listType,
  type CustomerRow,
  type CustomerType,
} from "@/lib/admin/customers";
import adminStyles from "../admin.module.css";
import styles from "./customers.module.css";

interface Props {
  rows: readonly CustomerRow[];
  query: string;
  blocked: boolean;
  type: CustomerType | null;
  page: number;
  more: boolean;
  timeZone: string;
}

/** Every customer (FR-M-10): search by name, email or phone; Type and Blocked filters; 50 a page. */
export function CustomersTable({ rows, query, blocked, type, page, more, timeZone }: Props) {
  const router = useRouter();
  const [text, setText] = useState(query);
  const sent = useRef(query);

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

  return (
    <section className={adminStyles.productsCard} aria-label="Customer list">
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

      {rows.length === 0 ? (
        <div className={adminStyles.empty}>
          <span className={adminStyles.emptyIcon} aria-hidden="true">
            <Users />
          </span>
          <h2 className={adminStyles.emptyTitle}>{filtered ? "No customers match" : "No customers yet"}</h2>
        </div>
      ) : (
        <div className={styles.tableScroll}>
          <table className={`${adminStyles.table} ${styles.customersTable}`} aria-label="Customers">
            <thead>
              <tr>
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
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest("a, button")) return;
                      router.push(href);
                    }}
                  >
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
          {page > 1 || more ? (
            <nav className={styles.pager} aria-label="Pages">
              <Link
                className={adminStyles.filterButton}
                href={listHref(query, blocked, page - 1, type)}
                aria-disabled={page <= 1}
                tabIndex={page <= 1 ? -1 : undefined}
              >
                Previous
              </Link>
              <span className={styles.muted}>Page {page}</span>
              <Link
                className={adminStyles.filterButton}
                href={listHref(query, blocked, page + 1, type)}
                aria-disabled={!more}
                tabIndex={!more ? -1 : undefined}
              >
                Next
              </Link>
            </nav>
          ) : null}
        </div>
      )}
    </section>
  );
}
