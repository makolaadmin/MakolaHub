"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus, Search, Truck } from "lucide-react";
import { Badge, Button, Money } from "@makola/ui";
import { findSuppliers, type SupplierList, type SupplierShow } from "@/lib/admin/suppliers";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { SupplierPanel } from "./SupplierPanel";
import styles from "./suppliers.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";

const SHOW: ReadonlyArray<{ value: SupplierShow; label: string }> = [
  { value: "all", label: "All suppliers" },
  { value: "pay", label: "To pay" },
  { value: "on", label: "In use" },
  { value: "off", label: "Off" },
];

/**
 * Inventory → Suppliers (ADR-110): everyone the business buys from, for what it sells and for
 * its equipment, in one list. A row opens the supplier's page; New supplier opens the panel.
 */
export function SuppliersView({ list, timeZone }: { list: SupplierList; timeZone: string }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<SupplierShow>("all");
  const { suppliers, seesStock, canPay } = list;
  const shown = findSuppliers(suppliers, query, show);
  const { rows, pager } = usePages(shown, `${show}|${query.trim()}`);
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Suppliers</h1>
        {list.canEdit ? (
          <div className={adminStyles.headActions}>
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              New supplier
            </Button>
          </div>
        ) : null}
      </header>

      <section className={adminStyles.productsCard} aria-label="Suppliers">
        <div className={adminStyles.toolbar} role="search" aria-label="Filter suppliers">
          <label className={adminStyles.filterSearch}>
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search suppliers…"
              aria-label="Search suppliers"
            />
          </label>
          <span className={adminStyles.filterSelect}>
            <select value={show} aria-label="Show" onChange={(event) => setShow(event.target.value as SupplierShow)}>
              {SHOW.filter((s) => canPay || s.value !== "pay").map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          <button
            type="button"
            className={adminStyles.filterButton}
            disabled={!query.trim() && show === "all"}
            onClick={() => {
              setQuery("");
              setShow("all");
            }}
          >
            Clear
          </button>
        </div>
        {shown.length === 0 ? (
          <EmptyList icon={<Truck />}>{suppliers.length === 0 ? "No suppliers yet" : "No matches"}</EmptyList>
        ) : (
          <div className={styles.scroll}>
            <table className={`${adminStyles.table} ${styles.rows}`} aria-label="Suppliers">
              {/* Set widths: searching changes the rows and moves no column. */}
              <colgroup>
                <col />
                <col className={`${styles.colContact} ${styles.wide}`} />
                <col className={`${styles.colPhone} ${styles.narrow}`} />
                <col className={`${styles.colEmail} ${styles.wide}`} />
                {canPay ? <col className={styles.colPay} /> : null}
                {seesStock ? <col className={`${styles.colDay} ${styles.narrow}`} /> : null}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Supplier</th>
                  <th scope="col" className={styles.wide}>
                    Contact
                  </th>
                  <th scope="col" className={styles.narrow}>
                    Phone
                  </th>
                  <th scope="col" className={styles.wide}>
                    Email
                  </th>
                  {canPay ? <th scope="col">To pay</th> : null}
                  {seesStock ? (
                    <th scope="col" className={styles.narrow}>
                      Last received
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} onClick={() => router.push(`/suppliers/${s.id}`)}>
                    <td>
                      <span className={styles.nameCell}>
                        <Link
                          href={`/suppliers/${s.id}`}
                          className={styles.rowLink}
                          data-off={s.isActive ? undefined : ""}
                          onClick={(event) => event.stopPropagation()}
                        >
                          {s.name}
                        </Link>
                        {s.isActive ? null : <Badge tone="neutral">Off</Badge>}
                      </span>
                      <span className={styles.phone}>{s.phone ?? s.contactName}</span>
                    </td>
                    <td className={`${adminStyles.muted} ${styles.wide}`}>{s.contactName}</td>
                    <td className={`${adminStyles.muted} ${styles.narrow}`}>{s.phone}</td>
                    <td className={`${adminStyles.muted} ${styles.wide}`}>{s.email}</td>
                    {canPay ? (
                      <td>
                        {s.owingCents > 0 ? (
                          <Money cents={s.owingCents} />
                        ) : s.withoutTotal > 0 ? (
                          <span className={adminStyles.muted}>No total yet</span>
                        ) : null}
                      </td>
                    ) : null}
                    {seesStock ? (
                      <td className={`${adminStyles.muted} ${styles.narrow}`}>
                        {s.lastReceivedAt ? day.format(new Date(s.lastReceivedAt)) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...pager} />
      </section>

      {adding ? (
        <SupplierPanel
          supplier={null}
          onClose={() => setAdding(false)}
          onSaved={(message) => {
            setAdding(false);
            flash(message, "good");
          }}
        />
      ) : null}
      {region}
    </>
  );
}
