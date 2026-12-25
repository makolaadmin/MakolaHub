import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import styles from "./overview.module.css";

export type OverviewTone = "neutral" | "warn" | "danger" | "info" | "positive";

export interface OverviewCard {
  readonly key: string;
  readonly label: string;
  /** A count, or an amount such as "$1,240.00". */
  readonly value: ReactNode;
  /** Something to see: the icon takes its tone. A neutral card always has it. */
  readonly lit: boolean;
  /** A few muted words beside the value, such as "in 30 days". */
  readonly note?: string;
  readonly tone: OverviewTone;
  readonly icon: ReactNode;
  /** The list filtered to this card; without one the card is a figure only (Reports). */
  readonly href?: string;
  readonly active?: boolean;
}

/**
 * The cards over an Admin list (Assets, Maintenance, Payouts; owner request 2026-12-24): each
 * links to the list filtered to it, the chosen one outlined. The icon takes its colour only
 * when there is something to see.
 */
export function Overview({ cards, label = "Overview" }: { cards: readonly OverviewCard[]; label?: string }) {
  const style = { "--cards": cards.length } as CSSProperties;
  const inner = (card: OverviewCard) => (
    <>
      <span className={styles.statLabel}>{card.label}</span>
      <span
        className={styles.statIcon}
        data-tone={card.lit || card.tone === "neutral" ? card.tone : undefined}
        aria-hidden="true"
      >
        {card.icon}
      </span>
      <span className={styles.statValue}>
        {card.value}
        {card.note ? <span className={styles.statNote}>{card.note}</span> : null}
      </span>
    </>
  );
  // Figures only (no card links anywhere): a region, and cards that do not lift on hover.
  if (cards.every((card) => !card.href)) {
    return (
      <section className={styles.overview} aria-label={label} style={style}>
        {cards.map((card) => (
          <div key={card.key} className={styles.stat} data-static="">
            {inner(card)}
          </div>
        ))}
      </section>
    );
  }
  return (
    // One row of as many cards as there are (four or five), two to a row on narrow screens.
    <nav className={styles.overview} aria-label={label} style={style}>
      {cards.map((card) =>
        card.href ? (
          <Link
            key={card.key}
            href={card.href}
            replace
            scroll={false}
            className={styles.stat}
            aria-current={card.active ? "true" : undefined}
          >
            {inner(card)}
          </Link>
        ) : (
          <div key={card.key} className={styles.stat} data-static="">
            {inner(card)}
          </div>
        ),
      )}
    </nav>
  );
}
