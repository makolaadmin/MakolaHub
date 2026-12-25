import Link from "next/link";
import { Badge } from "@makola/ui";
import type { StaffContext } from "@/lib/auth/staff";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { paymentsStatus, type PaymentsState } from "@/lib/payments/status";
import { askStripeAccount, stripeConfig } from "@/lib/payments/stripe";
import styles from "./settings.module.css";

/**
 * How online card payment stands (ADR-074): the Stripe account, its mode, when Stripe last
 * reached the site, and what is missing. Nothing is set here and no key is shown: the keys
 * are the server's, and each division's switch is under Ordering.
 */
export async function PaymentsCard({ client, timezone }: { client: StaffContext["client"]; timezone: string }) {
  const config = stripeConfig();
  const [{ data, error }, answer] = await Promise.all([
    client.rpc("payments_status"),
    config.configured ? askStripeAccount() : null,
  ]);
  if (error || !data) return <Frame badge={null} problems={["This could not be loaded. Reload the page."]} rows={[]} />;
  const state = data as unknown as PaymentsState;
  const status = paymentsStatus(config, answer, state);
  const heard = state.last_message_at
    ? new Intl.DateTimeFormat("en-US", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(
        new Date(state.last_message_at),
      )
    : "None yet";
  return (
    <Frame
      badge={<Badge tone={status.badge.tone}>{status.badge.label}</Badge>}
      problems={status.problems}
      calm={status.badge.tone === "neutral"}
      rows={[
        ["Stripe account", status.account],
        ["Last message from Stripe", heard],
        ...(["kitchen", "store"] as const)
          .filter((code) => state.divisions.some((d) => d.code === code))
          .map((code) => [
            <Link key={code} href={`/${code}/ordering`}>
              {DIVISION_WORDS[code].name} card payment
            </Link>,
            state.divisions.find((d) => d.code === code)?.on ? "On" : "Off",
          ]),
      ]}
    />
  );
}

/** While Stripe is asked, the card already has its size. */
export function PaymentsCardLoading() {
  return (
    <Frame
      badge={null}
      problems={[]}
      rows={["Stripe account", "Last message from Stripe", "Kitchen card payment", "Store card payment"].map((r) => [
        r,
        "…",
      ])}
    />
  );
}

function Frame({
  badge,
  rows,
  problems,
  calm = false,
}: {
  badge: React.ReactNode;
  rows: React.ReactNode[][];
  problems: readonly string[];
  /** Nothing is wrong; it is only not set up yet. */
  calm?: boolean;
}) {
  return (
    <section className={styles.card} aria-labelledby="payments-title">
      <div className={styles.cardHead}>
        <h2 id="payments-title">Online payments</h2>
        {badge}
      </div>
      {rows.length ? (
        <dl className={styles.facts}>
          {rows.map(([label, value], i) => (
            <div key={i}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {problems.length ? (
        <ul className={styles.problems} data-calm={calm || undefined}>
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
