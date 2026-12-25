"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Reveal } from "@makola/ui";
import styles from "./order.module.css";

/** The rest of a long order, unfolded and folded again by the link under it (UI_UX §2.8). */
export function ShowAll({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Reveal open={open}>{children}</Reveal>
      <button type="button" className={styles.showAll} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Show fewer" : `Show all ${count} items`}
        <ChevronDown aria-hidden="true" />
      </button>
    </>
  );
}
