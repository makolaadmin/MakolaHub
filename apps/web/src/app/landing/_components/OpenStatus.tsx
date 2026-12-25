"use client";

import { useEffect, useState } from "react";
import { localNow, openStatus, type OpenStatus as Status, type Schedule } from "@/lib/shop/hours";
import styles from "../landing.module.css";

const now = (schedule: Schedule): Status => openStatus(schedule, localNow(new Date(), schedule.timeZone));

/**
 * Open/closed status in the shop's time, from the hours in Admin (ADR-107). The server renders the status (the page is
 * regenerated every minute), so the text is right on first paint and nothing
 * shifts; the browser then keeps it current every minute.
 */
export function OpenStatus({ initial, schedule }: { initial: Status; schedule: Schedule }) {
  const [status, setStatus] = useState(initial);

  useEffect(() => {
    const id = setInterval(() => setStatus(now(schedule)), 60_000);
    // Catch up at once if the cached page is from an earlier minute.
    const first = setTimeout(() => setStatus(now(schedule)), 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [schedule]);

  const stateClass = status.state === "closed" ? styles.isClosed : status.state === "soon" ? styles.isSoon : "";

  return (
    <a className={`${styles.openStatus} ${stateClass}`} href="#visit">
      <span className={styles.dot} aria-hidden="true" />
      <span>{status.text}</span>
    </a>
  );
}
