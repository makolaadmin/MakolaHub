"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Landmark, Plus } from "lucide-react";
import { Badge, Button } from "@makola/ui";
import { formatCents } from "@/lib/admin/assets";
import {
  coverWords,
  DEPOSIT_LABEL,
  difference,
  payoutsHref,
  PAYOUTS_PER_PAGE,
  signedCents as signed,
  type Deposit,
  type DepositMethod,
  type Payouts,
  type PayoutsQuery,
} from "@/lib/admin/finance";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { Pager } from "../Pager";
import { DepositPanel, RecordDepositPanel } from "./DepositPanels";
import { RowDay } from "./RowDay";
import styles from "./finance.module.css";

/**
 * Finance → Payouts (ADR-113), for the admin: the deposits, each set against what the till took
 * on its days, so a short one shows. What waits for the bank is on the Overview (ADR-117); no cards here.
 */
export function PayoutsView({ payouts, query }: { payouts: Payouts; query: PayoutsQuery }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const [recording, setRecording] = useState(false);
  const [open, setOpen] = useState<Deposit | null>(null);

  const go = (next: Partial<PayoutsQuery>) =>
    start(() => router.replace(payoutsHref({ ...query, page: 1, ...next }), { scroll: false }));

  return (
    <div className={`${styles.page} ${styles.quiet}`}>
      {region}
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Payouts</h1>
        <div className={`${adminStyles.headActions} ${styles.headActions}`}>
          <Button variant="primary" onClick={() => setRecording(true)}>
            <Plus aria-hidden="true" />
            Record deposit
          </Button>
        </div>
      </header>

      <section className={`${adminStyles.productsCard} ${styles.list}`} aria-label="Deposits">
        <div className={adminStyles.toolbar} role="search" aria-label="Filter deposits">
          <span className={adminStyles.filterSelect}>
            <select
              value={query.method ?? ""}
              aria-label="Way of paying"
              onChange={(event) => go({ method: (event.target.value || null) as DepositMethod | null })}
            >
              <option value="">All ways of paying</option>
              {payouts.methods.map((m) => (
                <option key={m.method} value={m.method}>
                  {DEPOSIT_LABEL[m.method]}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          {query.method ? (
            <button type="button" className={adminStyles.filterButton} onClick={() => go({ method: null })}>
              Clear
            </button>
          ) : null}
        </div>

        <div className={styles.body} aria-busy={pending}>
          {payouts.deposits.length === 0 ? (
            <EmptyList icon={<Landmark />}>{query.method ? "No deposits of this kind" : "No deposits yet"}</EmptyList>
          ) : (
            <div className={styles.scroll}>
              <table className={`${adminStyles.table} ${styles.rows}`} aria-label="Deposits">
                <colgroup>
                  <col className={styles.colDay} />
                  <col className={`${styles.colMethod} ${styles.narrow}`} />
                  <col className={styles.narrow} />
                  <col className={`${styles.colMoney} ${styles.wide}`} />
                  <col className={styles.colMoney} />
                  <col className={styles.colMoney} />
                  <col className={`${styles.colReference} ${styles.wide}`} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Deposited</th>
                    <th scope="col" className={styles.narrow}>
                      Way of paying
                    </th>
                    <th scope="col" className={styles.narrow}>
                      Covers
                    </th>
                    <th scope="col" className={`${styles.num} ${styles.wide}`}>
                      Taken
                    </th>
                    <th scope="col" className={styles.num}>
                      Amount
                    </th>
                    <th scope="col" className={styles.num}>
                      Difference
                    </th>
                    <th scope="col" className={styles.wide}>
                      Reference
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.deposits.map((d) => {
                    const gap = difference(d);
                    return (
                      <tr key={d.id} className={d.voidedAt ? styles.voided : undefined} onClick={() => setOpen(d)}>
                        <td>
                          <button
                            type="button"
                            className={`${styles.rowLink} ${styles.struck}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpen(d);
                            }}
                          >
                            <RowDay day={d.depositedOn} />
                          </button>
                        </td>
                        <td className={styles.narrow}>{DEPOSIT_LABEL[d.method]}</td>
                        <td className={`${adminStyles.muted} ${styles.narrow}`}>
                          {coverWords(d.coversFrom, d.coversTo)}
                        </td>
                        <td className={`${styles.num} ${styles.wide}`}>{formatCents(d.expectedCents)}</td>
                        <td className={`${styles.num} ${styles.struck}`}>{formatCents(d.amountCents)}</td>
                        <td className={styles.num}>
                          {d.voidedAt ? (
                            <Badge tone="neutral">Voided</Badge>
                          ) : (
                            <span className={gap < 0 ? styles.short : gap === 0 ? adminStyles.muted : undefined}>
                              {signed(gap)}
                              {gap < 0 ? <span className="sr-only"> short</span> : null}
                            </span>
                          )}
                        </td>
                        <td className={`${adminStyles.muted} ${styles.wide}`}>{d.reference}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager
            page={query.page}
            size={PAYOUTS_PER_PAGE}
            total={payouts.total}
            quiet
            hrefFor={(page) => payoutsHref({ ...query, page })}
          />
        </div>
      </section>

      {recording ? (
        <RecordDepositPanel
          payouts={payouts}
          method={query.method}
          onClose={() => setRecording(false)}
          onDone={(message) => {
            setRecording(false);
            flash(message);
          }}
        />
      ) : null}
      {open ? (
        <DepositPanel
          deposit={open}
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
