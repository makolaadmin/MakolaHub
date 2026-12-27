import Image from "next/image";
import type { ReactNode } from "react";
import { ArrowLeft, ChefHat, KeyRound, ShoppingBasket } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { accountFrame, business, MEDIA } from "../content";
import styles from "./account.module.css";

const POINT_ICONS = { kitchen: ChefHat, store: ShoppingBasket, once: KeyRound } as const;

/**
 * The frame of the Makola account pages on the main site (ADR-051; UI_UX §2.9):
 * a slim bar with the brand and a way back to the market, a photo panel saying
 * what the account is for, and the account card beside it.
 */
export function AccountFrame({ children }: { children: ReactNode }) {
  return (
    <div className={styles.frame}>
      <header className={styles.bar}>
        <a className={styles.brand} href="/">
          <LogoMark className={styles.mark} />
          {business.name}
        </a>
        <a className={styles.back} href="/">
          <ArrowLeft aria-hidden="true" />
          <span className={styles.backLabel}>{accountFrame.back}</span>
        </a>
      </header>
      <div className={styles.split}>
        <aside className={styles.visual}>
          <Image src={`${MEDIA}/${accountFrame.image}`} alt="" fill sizes="(max-width: 900px) 0px, 50vw" priority />
          <div className={styles.visualCopy}>
            <p className={styles.eyebrow}>{accountFrame.eyebrow}</p>
            <h2>{accountFrame.title}</h2>
            <ul>
              {accountFrame.points.map((point) => {
                const Icon = POINT_ICONS[point.icon];
                return (
                  <li key={point.text}>
                    <span aria-hidden="true">
                      <Icon />
                    </span>
                    {point.text}
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
        <div className={styles.pane}>{children}</div>
      </div>
    </div>
  );
}
