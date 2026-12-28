"use client";

import { useEffect, type RefObject } from "react";
import { ReceiptText, ScanBarcode, Search, X } from "lucide-react";
import { Menu, type MenuEntry } from "@makola/ui";
import { PosLogo } from "@makola/ui/pos";
import { SiteSyncLight } from "@/components/staff/SiteSyncLight";
import { SideSwitch } from "./SideSwitch";
import type { Side } from "./till-side";
import styles from "./checkout.module.css";

interface Props {
  readonly side: Side;
  /** Null for a cashier who may not take payment: there is no other side. */
  readonly onSide: ((side: Side) => void) | null;
  /** How many items wait in the other side's cart. */
  readonly waiting: number;
  readonly scanRef: RefObject<HTMLInputElement | null>;
  readonly search: string;
  readonly onSearch: (text: string) => void;
  /** Enter after something typed. A scan goes to the till itself (useScanner). */
  readonly onEnter: () => void;
  readonly ordersRef: RefObject<HTMLButtonElement | null>;
  readonly ordersOpen: boolean;
  readonly onOrders: () => void;
  readonly unpaid: number;
  readonly staffName: string;
  readonly till: string;
  readonly account: readonly MenuEntry[];
  readonly offline: boolean;
  readonly locked: boolean;
  /** A payment has the keyboard: digits are money, not a barcode. */
  readonly paying: boolean;
  /** On a shop server (ADR-133): the sync light stands by the logo. */
  readonly site?: boolean;
}

/** Two letters stand for the cashier: "Ama Unified" is AU. */
const initials = (name: string) => {
  const words = name.trim().split(/\s+/);
  return [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => word?.[0] ?? "").join("");
};

/**
 * The top of the till, one bar for both sides (ADR-097): what Order and Checkout share stands
 * here and never moves, so the cashier's hand finds the switch, the search and Orders in the same
 * place. Any key outside a field goes to the box, and with a mouse the box takes the cursor back
 * after each click, so it always looks as ready as it is. A scan needs neither (useScanner).
 */
export function PosTop({
  side,
  onSide,
  waiting,
  scanRef,
  search,
  onSearch,
  onEnter,
  ordersRef,
  ordersOpen,
  onOrders,
  unpaid,
  staffName,
  till,
  account,
  offline,
  locked,
  paying,
  site = false,
}: Props) {
  useEffect(() => {
    // Not on a touch screen, where it would open the on-screen keyboard.
    if (locked || paying || !window.matchMedia("(pointer: fine)").matches) return;
    if (!document.querySelector("dialog[open]")) scanRef.current?.focus({ preventScroll: true });
    let mouse = false;
    let timer = 0;
    const take = (from: Element | null) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const now = document.activeElement;
        // Only when nothing else took the cursor: a field, or Orders giving it back.
        if (from && now && now !== document.body && !now.contains(from)) return;
        if (document.querySelector("dialog[open]") || !window.getSelection()?.isCollapsed) return;
        scanRef.current?.focus({ preventScroll: true });
      });
    };
    const onPointer = () => (mouse = true);
    const onKey = () => (mouse = false);
    const onClick = (event: MouseEvent) => {
      const at = event.target;
      if (!mouse || !(at instanceof Element)) return;
      if (at.closest("input, textarea, select, [contenteditable], [aria-haspopup], [role='menu'], dialog")) return;
      take(at);
    };
    // A window finished with the mouse; one finished with the keyboard gives its own place back.
    const onClose = () => {
      if (mouse) take(null);
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("click", onClick);
    window.addEventListener("close", onClose, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("click", onClick);
      window.removeEventListener("close", onClose, true);
    };
  }, [side, locked, paying, scanRef]);
  useEffect(() => {
    if (locked || paying) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
      const at = event.target;
      if (
        at instanceof HTMLElement &&
        at.closest("input:not([type='radio']), textarea, select, [contenteditable], [role='menu']")
      )
        return;
      if (document.querySelector("dialog[open]")) return;
      // The key itself then lands in the box.
      scanRef.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [locked, paying, scanRef]);

  return (
    <header className={styles.top} data-site={site || undefined}>
      <PosLogo />
      {site ? (
        <div className={styles.sync}>
          <SiteSyncLight />
        </div>
      ) : null}
      {onSide ? <SideSwitch side={side} waiting={waiting} onChange={onSide} /> : null}
      <form
        role="search"
        className={styles.scan}
        onSubmit={(event) => {
          event.preventDefault();
          onEnter();
        }}
      >
        <label>
          <ScanBarcode aria-hidden="true" />
          <input
            ref={scanRef}
            aria-label="Scan or search an item"
            placeholder="Scan or search an item"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onSearch("");
            }}
          />
        </label>
        {search ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onSearch("");
              scanRef.current?.focus();
            }}
          >
            <X aria-hidden="true" />
          </button>
        ) : null}
        <button type="submit" aria-label="Search">
          <Search aria-hidden="true" />
        </button>
      </form>
      <button
        ref={ordersRef}
        type="button"
        className={styles.ordersButton}
        aria-label={unpaid ? `Orders, ${unpaid} unpaid` : "Orders"}
        aria-pressed={ordersOpen}
        onClick={onOrders}
      >
        <span className={styles.ordersIcon} aria-hidden="true">
          <ReceiptText />
          {unpaid ? <b>{unpaid > 99 ? "99+" : unpaid}</b> : null}
        </span>
        <span>Orders</span>
      </button>
      <div className={styles.who}>
        <Menu
          label={`${staffName}, ${till}`}
          trigger={
            <>
              <span className={styles.circle} aria-hidden="true">
                {initials(staffName)}
              </span>
              <span className={styles.hidden}>{`${staffName}, ${till}`}</span>
            </>
          }
          // A touch screen has no hover: the menu says who is signed in too.
          items={[
            { label: `${staffName} · ${till}`, onSelect: () => {}, disabled: true },
            { separator: true },
            ...account,
          ]}
        />
        <span className={styles.online} data-offline={offline ? "" : undefined} role="status">
          {offline ? "Offline" : "Online"}
        </span>
        <div className={styles.whoCard} aria-hidden="true">
          <strong>{staffName}</strong>
          <small>{till}</small>
        </div>
      </div>
    </header>
  );
}
