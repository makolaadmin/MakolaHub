import type { ReactNode } from "react";
import Link from "next/link";
import { Banknote, CalendarDays, CalendarRange, ChevronRight, CircleCheck, ShoppingBag } from "lucide-react";
import { Badge } from "@makola/ui";
import { formatCents } from "@/lib/admin/assets";
import { dueAt, firstName, greeting, longDay, wallClock, type Change } from "@/lib/admin/dashboard";
import type { DashboardData } from "@/lib/admin/dashboard-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import type { OrderRow } from "@/lib/admin/orders";
import adminStyles from "../admin.module.css";
import { Overview, type OverviewCard } from "../Overview";
import { LiveOrders, type LiveConfig } from "../orders/LiveOrders";
import { STATUS } from "../orders/order-status";
import { DailyChart } from "../reports/DailyChart";
import styles from "./dashboard.module.css";

/** "↑ 12%", "↓ 4%", or nothing when last week had nothing by now or the same. */
function changeWords(change: Change): string | undefined {
  if (change.percent === null || change.direction === "same") return undefined;
  return `${change.direction === "up" ? "↑" : "↓"} ${change.percent}%`;
}

/** When a part is due, in the shop's time: "12:30 PM", "Tomorrow 9:00 AM", "Sat 9:00 AM". */
function dueWords(row: OrderRow, today: string, timeZone: string): string {
  const at = new Date(dueAt(row));
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(at);
  const day = wallClock(at, timeZone).date;
  if (day === today) return time;
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (day === tomorrow) return `Tomorrow ${time}`;
  if (day < today) return time;
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(at);
  return `${weekday} ${time}`;
}

const STATE_WORDS = { open: "Open", paused: "Paused", till: "Till only", closed: "Closed" } as const;

/**
 * Two cards side by side, the wide one first, and of one height; one alone takes the row.
 * On a narrow screen they stack, and `narrowFirst` puts the narrow one on top (what needs
 * someone comes before the chart).
 */
function pair(wide: ReactNode, narrow: ReactNode, narrowFirst = false) {
  if (!wide || !narrow) return wide || narrow ? <div className={styles.single}>{wide ?? narrow}</div> : null;
  return (
    <div className={styles.split} data-narrow-first={narrowFirst ? "" : undefined}>
      {wide}
      {narrow}
    </div>
  );
}

/**
 * Admin → Dashboard (ADR-125): the business today, for whoever opens Admin, each part only
 * when the person may see it. A greeting and the shops' state; four figures; sales over two
 * weeks beside what needs someone; then the orders next due beside what sells most. Every
 * figure opens the page it comes from.
 */
export function DashboardView({ data, live, now }: { data: DashboardData; live: LiveConfig | null; now: number }) {
  const { sales, orders } = data;

  // Two cards for today, then the week and the month (owner, 2026-12-24); staff without Reports see Orders today only.
  const cards: OverviewCard[] = [];
  if (sales) {
    cards.push({
      key: "sales",
      label: "Sales today",
      value: formatCents(sales.todayCents),
      lit: sales.todayCents > 0,
      note: changeWords(sales.change),
      tone: "positive",
      icon: <Banknote />,
      href: "/reports?range=today",
    });
  }
  if (orders) {
    cards.push({
      key: "orders",
      label: "Orders today",
      value: String(orders.today),
      lit: orders.today > 0,
      tone: "info",
      icon: <ShoppingBag />,
      href: "/orders",
    });
  }
  if (sales?.week) {
    cards.push({
      key: "week",
      label: "This week",
      value: formatCents(sales.week.cents),
      lit: sales.week.cents > 0,
      note: changeWords(sales.week.change),
      tone: "neutral",
      icon: <CalendarDays />,
      href: `/reports?range=custom&from=${sales.week.from}&to=${data.today}`,
    });
  }
  if (sales?.month) {
    cards.push({
      key: "month",
      label: "This month",
      value: formatCents(sales.month.cents),
      lit: sales.month.cents > 0,
      note: changeWords(sales.month.change),
      tone: "neutral",
      icon: <CalendarRange />,
      href: "/reports?range=month",
    });
  }

  const attention = data.watching ? (
    <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="attention-title">
      <h2 id="attention-title" className={styles.cardTitle}>
        Needs attention
      </h2>
      {data.attention.length === 0 ? (
        <div className={styles.clear}>
          <CircleCheck aria-hidden="true" />
          <span className={styles.clearTitle}>All clear</span>
        </div>
      ) : (
        <ul className={styles.list}>
          {data.attention.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className={styles.row}>
                <span className={styles.dot} data-tone={item.tone} aria-hidden="true" />
                <span className={styles.rowLabel}>{item.label}</span>
                <span className={styles.count}>{item.count}</span>
                <ChevronRight className={styles.chevron} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  ) : null;

  const upcoming = orders ? (
    <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="upcoming-title">
      <h2 id="upcoming-title" className={styles.cardTitle}>
        Coming up
      </h2>
      {data.upcoming.length === 0 ? (
        <p className={styles.empty}>No open orders.</p>
      ) : (
        <ul className={styles.list}>
          {data.upcoming.map((row) => {
            const late =
              (row.status === "pending" || row.status === "accepted" || row.status === "preparing") && dueAt(row) < now;
            const status = STATUS[row.status];
            return (
              <li key={row.id}>
                <Link href={`/orders/${row.id}`} className={styles.row}>
                  <span className={styles.time} data-late={late ? "" : undefined}>
                    {dueWords(row, data.today, data.timeZone)}
                    {late ? <span className="sr-only">, late</span> : null}
                  </span>
                  <span className={styles.who}>
                    <span className={styles.number}>{row.label}</span>
                    <span className={styles.name}>{row.contact_name ?? "Walk-in"}</span>
                  </span>
                  <span className={styles.badge}>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  ) : null;

  const best = sales ? (
    <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="best-title">
      <h2 id="best-title" className={styles.cardTitle}>
        Best sellers
      </h2>
      {sales.best.length === 0 ? (
        <p className={styles.empty}>Nothing sold in these days.</p>
      ) : (
        <ol className={styles.list}>
          {sales.best.map((item, n) => (
            <li key={item.key} className={`${styles.row} ${styles.seller}`}>
              <span className={styles.rank}>{n + 1}</span>
              <span className={styles.rowLabel}>{item.name}</span>
              <span className={styles.sold}>
                {item.quantity}
                <span className="sr-only"> sold</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  ) : null;

  const chart = sales ? (
    <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="sales-title">
      <h2 id="sales-title" className={styles.cardTitle}>
        Last 14 days
      </h2>
      <DailyChart
        days={sales.days}
        currency={sales.currency}
        label="Net sales by day"
        count={["order", "orders"]}
        empty="No sales in these days"
        where="Reports lists every figure."
      />
    </section>
  ) : null;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.hello}>
          <h1 className={adminStyles.productsTitle}>
            {greeting(data.minute)}, {firstName(data.name)}
          </h1>
          <p className={styles.date}>{longDay(data.today)}</p>
        </div>
        {data.outlets.length ? (
          <ul className={styles.outlets} aria-label="The shops now">
            {data.outlets.map((o) => (
              // The dot says it; a word only when the shop is not simply open. The rest on hover.
              <li
                key={o.division}
                className={styles.outlet}
                data-state={o.state}
                title={[o.words, o.detail].filter(Boolean).join(" · ")}
              >
                <span className={styles.outletDot} aria-hidden="true" />
                <span>{DIVISION_WORDS[o.division].name}</span>
                {o.state === "open" ? (
                  <span className="sr-only">{STATE_WORDS.open}</span>
                ) : (
                  <span className={styles.outletWords}>{STATE_WORDS[o.state]}</span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {live ? <LiveOrders config={live} pollSeconds={60} quiet /> : null}
      </header>

      {cards.length ? <Overview cards={cards} label="Today" /> : null}

      {pair(sales ? chart : upcoming, attention, true)}
      {pair(sales ? upcoming : null, best)}
    </div>
  );
}
