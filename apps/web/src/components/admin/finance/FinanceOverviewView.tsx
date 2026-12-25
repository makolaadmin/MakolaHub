import Link from "next/link";
import { Banknote, CalendarRange, Landmark, TriangleAlert } from "lucide-react";
import { formatCents, formatDay } from "@/lib/admin/assets";
import {
  coverWords,
  DEPOSIT_LABEL,
  difference,
  isDepositMethod,
  monthHref,
  payoutsHref,
  refundsHref,
  returnLabel,
  signedCents,
  type FinanceOverview,
  type TxMethod,
} from "@/lib/admin/finance";
import adminStyles from "../admin.module.css";
import { Overview } from "../Overview";
import { DailyChart } from "../reports/DailyChart";
import styles from "./finance.module.css";

/**
 * Finance → Overview (ADR-117), for the admin: the money at a glance. The cards hold what
 * matters (today, the month, what waits for the bank, refunds to see to), each opening the
 * page it comes from; then net takings over fourteen days, the month by way of paying, and the
 * latest deposits with their differences.
 */
export function FinanceOverviewView({ data }: { data: FinanceOverview }) {
  const waiting = data.waiting.reduce((sum, m) => sum + m.waitingCents, 0);
  const since = data.waiting
    .filter((m) => m.waitingCents !== 0 && m.waitingFrom)
    .map((m) => m.waitingFrom!)
    .sort()[0];
  const waitingOf = (method: string) => data.waiting.find((m) => m.method === method);
  const monthName = formatDay(data.month).split(" ")[0];

  return (
    <div className={`${styles.page} ${styles.quiet}`}>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Finance</h1>
      </header>

      <Overview
        cards={[
          {
            key: "today",
            label: "Net today",
            value: formatCents(data.today.netCents),
            lit: data.today.payments > 0,
            note: `${data.today.payments} ${data.today.payments === 1 ? "payment" : "payments"}`,
            tone: "positive",
            icon: <Banknote />,
            active: false,
            href: "/transactions",
          },
          {
            key: "month",
            label: `Net in ${monthName}`,
            value: formatCents(data.thisMonth.netCents),
            lit: data.thisMonth.payments > 0,
            note:
              data.thisMonth.refundsCents > 0 ? `${formatCents(data.thisMonth.refundsCents)} given back` : undefined,
            tone: "neutral",
            icon: <CalendarRange />,
            active: false,
            href: monthHref(data),
          },
          {
            key: "bank",
            label: "Waiting for the bank",
            value: formatCents(waiting),
            lit: waiting !== 0,
            note: since ? `since ${coverWords(since, since)}` : undefined,
            tone: waiting !== 0 ? "warn" : "positive",
            icon: <Landmark />,
            active: false,
            href: "/payouts",
          },
          {
            key: "refunds",
            label: "Refunds to see to",
            value: String(data.attention),
            lit: data.attention > 0,
            note: data.attention > 0 ? formatCents(data.attentionCents) : undefined,
            tone: "danger",
            icon: <TriangleAlert />,
            active: false,
            href: refundsHref({ state: "attention", way: null, page: 1 }),
          },
        ]}
      />

      <div className={styles.split}>
        <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="days-title">
          <h2 id="days-title" className={styles.cardTitle}>
            Net takings, last 14 days
          </h2>
          <DailyChart
            days={data.days}
            currency="USD"
            label="Net takings by day"
            count={["payment", "payments"]}
            empty="Nothing taken in these days"
            where="Transactions lists every payment and refund."
          />
        </section>

        <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="ways-title">
          <h2 id="ways-title" className={styles.cardTitle}>
            {monthName} by way of paying
          </h2>
          {data.methods.length === 0 ? (
            <p className={styles.line}>Nothing taken this month.</p>
          ) : (
            <table className={`${adminStyles.table} ${styles.mini}`} aria-labelledby="ways-title">
              <thead>
                <tr>
                  <th scope="col">Way</th>
                  <th scope="col" className={styles.num}>
                    Net
                  </th>
                  <th scope="col" className={styles.num}>
                    To bank
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.methods.map((m) => {
                  const bank = waitingOf(m.method);
                  return (
                    <tr key={m.method}>
                      <td>
                        <Link href={monthHref(data, m.method as TxMethod)} className={styles.orderLink}>
                          {returnLabel(m.method)}
                        </Link>
                      </td>
                      <td className={styles.num}>{formatCents(m.netCents)}</td>
                      <td className={styles.num}>
                        {bank && isDepositMethod(m.method) ? (
                          <Link
                            href={payoutsHref({ method: m.method, page: 1 })}
                            className={
                              bank.waitingCents !== 0 ? styles.orderLink : `${styles.orderLink} ${adminStyles.muted}`
                            }
                          >
                            {formatCents(bank.waitingCents)}
                          </Link>
                        ) : (
                          <span className={adminStyles.muted}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="deposits-title">
        <div className={styles.cardHead}>
          <h2 id="deposits-title" className={styles.cardTitle}>
            Latest deposits
          </h2>
          <Link href="/payouts" className={styles.orderLink}>
            All deposits
          </Link>
        </div>
        {data.deposits.length === 0 ? (
          <p className={styles.line}>No deposits yet.</p>
        ) : (
          <table className={`${adminStyles.table} ${styles.mini}`} aria-labelledby="deposits-title">
            <thead>
              <tr>
                <th scope="col">Deposited</th>
                <th scope="col">Way of paying</th>
                <th scope="col">Covers</th>
                <th scope="col" className={styles.num}>
                  Amount
                </th>
                <th scope="col" className={styles.num}>
                  Difference
                </th>
              </tr>
            </thead>
            <tbody>
              {data.deposits.map((d) => {
                const gap = difference(d);
                return (
                  <tr key={d.id}>
                    <td>{formatDay(d.depositedOn)}</td>
                    <td>{DEPOSIT_LABEL[d.method]}</td>
                    <td className={adminStyles.muted}>{coverWords(d.coversFrom, d.coversTo)}</td>
                    <td className={styles.num}>{formatCents(d.amountCents)}</td>
                    <td className={styles.num}>
                      <span className={gap < 0 ? styles.short : gap === 0 ? adminStyles.muted : undefined}>
                        {signedCents(gap)}
                        {gap < 0 ? <span className="sr-only"> short</span> : null}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
