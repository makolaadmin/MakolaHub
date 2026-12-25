"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus, Undo2 } from "lucide-react";
import { Badge, Button } from "@makola/ui";
import { formatCents } from "@/lib/admin/assets";
import {
  orderWords,
  REFUND_KIND_WORDS,
  REFUND_STATE_LABEL,
  REFUND_STATES,
  REFUND_WAY_LABEL,
  REFUND_WAYS,
  refundsHref,
  REFUNDS_PER_PAGE,
  returnLabel,
  type Refund,
  type RefundState,
  type Refunds,
  type RefundsQuery,
  type RefundWay,
} from "@/lib/admin/finance";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { Pager } from "../Pager";
import { RecordRefundPanel, RefundPanel, STATE_TONE } from "./RefundPanels";
import { RowDay } from "./RowDay";
import styles from "./finance.module.css";

/**
 * Finance → Refunds (ADR-114), for the admin: every refund, online and at the counter, filtered
 * by state and way (the Overview's card opens the ones that need the admin). Record refund
 * gives money back at the counter, on an order.
 */
export function RefundsView({ refunds, query }: { refunds: Refunds; query: RefundsQuery }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const [recording, setRecording] = useState(false);
  const [open, setOpen] = useState<Refund | null>(null);

  const go = (next: Partial<RefundsQuery>) =>
    start(() => router.replace(refundsHref({ ...query, page: 1, ...next }), { scroll: false }));
  const filtered = query.state !== null || query.way !== null;

  return (
    <div className={`${styles.page} ${styles.quiet}`}>
      {region}
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Refunds</h1>
        <div className={`${adminStyles.headActions} ${styles.headActions}`}>
          <Button variant="primary" onClick={() => setRecording(true)}>
            <Plus aria-hidden="true" />
            Record refund
          </Button>
        </div>
      </header>

      <section className={`${adminStyles.productsCard} ${styles.list}`} aria-label="Refunds">
        <div className={adminStyles.toolbar} role="search" aria-label="Filter refunds">
          <span className={adminStyles.filterSelect}>
            <select
              value={query.state ?? ""}
              aria-label="State"
              onChange={(event) => go({ state: (event.target.value || null) as RefundState | null })}
            >
              <option value="">All states</option>
              {REFUND_STATES.map((s) => (
                <option key={s} value={s}>
                  {REFUND_STATE_LABEL[s]}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          <span className={adminStyles.filterSelect}>
            <select
              value={query.way ?? ""}
              aria-label="Way"
              onChange={(event) => go({ way: (event.target.value || null) as RefundWay | null })}
            >
              <option value="">Online and counter</option>
              {REFUND_WAYS.map((w) => (
                <option key={w} value={w}>
                  {REFUND_WAY_LABEL[w]}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          {filtered ? (
            <button type="button" className={adminStyles.filterButton} onClick={() => go({ state: null, way: null })}>
              Clear
            </button>
          ) : null}
        </div>

        <div className={styles.body} aria-busy={pending}>
          {refunds.refunds.length === 0 ? (
            <EmptyList icon={<Undo2 />}>{filtered ? "No refunds of this kind" : "No refunds yet"}</EmptyList>
          ) : (
            <div className={styles.scroll}>
              <table className={`${adminStyles.table} ${styles.rows}`} aria-label="Refunds">
                <colgroup>
                  <col className={styles.colDay} />
                  <col className={styles.colOrder} />
                  <col className={`${styles.colMethod} ${styles.narrow}`} />
                  <col className={styles.narrow} />
                  <col className={`${styles.colBy} ${styles.wide}`} />
                  <col className={styles.colMoney} />
                  <col className={styles.colState} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Order</th>
                    <th scope="col" className={styles.narrow}>
                      Given back
                    </th>
                    <th scope="col" className={styles.narrow}>
                      Reason
                    </th>
                    <th scope="col" className={styles.wide}>
                      By
                    </th>
                    <th scope="col" className={styles.num}>
                      Amount
                    </th>
                    <th scope="col">State</th>
                  </tr>
                </thead>
                <tbody>
                  {refunds.refunds.map((r) => (
                    <tr
                      key={r.id}
                      className={r.state === "canceled" ? styles.voided : undefined}
                      onClick={() => setOpen(r)}
                    >
                      <td>
                        <button
                          type="button"
                          className={styles.rowLink}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(r);
                          }}
                        >
                          <RowDay day={r.day} />
                        </button>
                      </td>
                      <td>
                        {r.groupId ? (
                          <Link
                            href={`/orders/${r.groupId}`}
                            className={styles.orderLink}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {orderWords(r)}
                          </Link>
                        ) : (
                          orderWords(r)
                        )}
                      </td>
                      <td className={styles.narrow}>{returnLabel(r.method)}</td>
                      <td className={`${adminStyles.muted} ${styles.clip} ${styles.narrow}`}>
                        {r.reason ?? REFUND_KIND_WORDS[r.kind] ?? ""}
                      </td>
                      <td className={`${adminStyles.muted} ${styles.wide}`}>
                        {r.by ?? (r.way === "online" ? "Stripe" : "")}
                      </td>
                      <td className={`${styles.num} ${styles.struck}`}>{formatCents(r.amountCents)}</td>
                      <td>
                        <Badge tone={STATE_TONE[r.state]} className={styles.badge}>
                          {REFUND_STATE_LABEL[r.state]}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager
            page={query.page}
            size={REFUNDS_PER_PAGE}
            total={refunds.total}
            quiet
            hrefFor={(page) => refundsHref({ ...query, page })}
          />
        </div>
      </section>

      {recording ? (
        <RecordRefundPanel
          location={refunds.location}
          onClose={() => setRecording(false)}
          onDone={(message) => {
            setRecording(false);
            flash(message);
          }}
        />
      ) : null}
      {open ? (
        <RefundPanel
          refund={open}
          onClose={() => setOpen(null)}
          onDone={(message) => {
            setOpen(null);
            flash(message);
          }}
        />
      ) : null}
    </div>
  );
}
