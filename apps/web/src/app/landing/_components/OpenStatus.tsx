"use client";

import { useEffect, useState } from "react";
import { business } from "../content";
import { computeOpenStatus, zonedDayAndMinutes, type OpenStatus as Status } from "../open-status";
import styles from "../landing.module.css";

const now = (): Status => {
  const { day, minutes } = zonedDayAndMinutes(new Date(), business.timeZone);
  return computeOpenStatus(day, minutes);
};

/**
 * Open/closed status in Houston time. The server renders the status (the page is
 * regenerated every minute), so the text is right on first paint and nothing
 * shifts; the browser then keeps it current every minute.
 */
export function OpenStatus({ initial }: { initial: Status }) {
  const [status, setStatus] = useState(initial);

  useEffect(() => {
    const id = setInterval(() => setStatus(now()), 60_000);
    // Catch up at once if the cached page is from an earlier minute.
    const first = setTimeout(() => setStatus(now()), 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, []);

  const stateClass = status.state === "closed" ? styles.isClosed : status.state === "soon" ? styles.isSoon : "";

  return (
    <a className={`${styles.openStatus} ${stateClass}`} href="#visit">
      <span className={styles.dot} aria-hidden="true" />
      <span>{status.text}</span>
    </a>
  );
}
