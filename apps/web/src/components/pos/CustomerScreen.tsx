"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Check, Flame, Maximize, ShoppingBasket } from "lucide-react";
import { Money } from "@makola/ui";
import { followTill, type ScreenLine, type ScreenRow, type ScreenView } from "@/lib/pos/customer-screen";
import styles from "./customer-screen.module.css";

/** What the customer sees (ADR-111): a welcome, their items, the code to pay with, and thanks. */
export function CustomerScreen() {
  const [view, setView] = useState<ScreenView>({ show: "waiting" });
  useEffect(() => followTill(setView), []);
  return (
    <main className={styles.screen}>
      {view.show === "waiting" ? <Waiting /> : <Sale view={view} />}
      {/* For whoever puts the window on this monitor; gone once it fills it. */}
      <button
        type="button"
        className={styles.fill}
        aria-label="Fill the screen"
        onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}
      >
        <Maximize aria-hidden="true" />
      </button>
    </main>
  );
}

const Logo = () => (
  <span className={styles.logo}>
    Makola
    <Flame aria-hidden="true" />
  </span>
);

const Waiting = () => (
  <div className={styles.waiting}>
    <div className={styles.food}>
      <Image src="/media/landing/mak3.jpg" alt="" fill sizes="50vw" priority />
    </div>
    <div className={styles.hello}>
      <Logo />
      <h1>Welcome</h1>
    </div>
  </div>
);

function Sale({ view }: { view: Exclude<ScreenView, { show: "waiting" }> }) {
  const change = view.show === "thanks" ? view.changeCents : null;
  return (
    <>
      <header className={styles.top}>
        <Logo />
      </header>
      <div className={styles.columns}>
        <section className={styles.card}>
          {view.show === "thanks" ? (
            <div className={styles.thanks}>
              <span>
                <Check aria-hidden="true" />
              </span>
              <h1>Thank you</h1>
            </div>
          ) : view.code ? (
            <Zelle {...view.code} />
          ) : (
            <Lines lines={view.lines} />
          )}
        </section>
        <aside className={styles.sums}>
          <dl>
            {view.rows.map((row, index) => (
              <Row key={index} {...row} />
            ))}
          </dl>
          <p className={styles.total} data-change={change === null ? undefined : ""}>
            <span>{change === null ? "Total" : "Your change"}</span>
            <strong>
              {change !== null ? (
                <Money cents={change} />
              ) : view.totalCents === null ? (
                // Its place is kept for the moment the server needs.
                "\u00a0"
              ) : (
                <Money cents={view.totalCents} />
              )}
            </strong>
          </p>
        </aside>
      </div>
    </>
  );
}

const Row = ({ label, cents, kind }: ScreenRow) => (
  <div>
    <dt>{label}</dt>
    <dd>
      {kind === "savings" ? "−" : null}
      {cents === null ? "…" : <Money cents={cents} />}
    </dd>
  </div>
);

const Lines = ({ lines }: { lines: readonly ScreenLine[] }) => (
  <ul className={styles.lines} aria-label="Your items" data-many={lines.length > 6 ? "" : undefined}>
    {lines.map((line) => (
      <li key={line.key}>
        {line.photo ? (
          // Storage images are already sized (900px WebP).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={line.photo} alt="" />
        ) : (
          <span className={styles.noPhoto} aria-hidden="true">
            <ShoppingBasket />
          </span>
        )}
        <div>
          <span>{line.name}</span>
          {line.detail ? <small>{line.detail}</small> : null}
        </div>
        <span className={styles.count}>{line.quantity > 1 ? `× ${line.quantity}` : null}</span>
        <Money cents={line.cents} />
      </li>
    ))}
  </ul>
);

/** The amount is typed by the customer: the bank's code does not hold one. */
const Zelle = ({ cents, image }: { cents: number; image: string | null }) => (
  <div className={styles.code}>
    {image ? (
      // The shop's own code, sent by the till (Admin → Settings).
      // eslint-disable-next-line @next/next/no-img-element
      <img src={image} alt="Zelle code to scan" />
    ) : null}
    <div>
      <h1>Pay with Zelle</h1>
      <p>{image ? "Scan in your bank’s app" : "In your bank’s app"}</p>
      <hr />
      <p>Amount to enter</p>
      <strong>
        <Money cents={cents} />
      </strong>
    </div>
  </div>
);
