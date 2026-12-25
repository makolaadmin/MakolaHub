"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../lib/cx";
import { usePresence } from "../lib/presence";
import buttonStyles from "./Button.module.css";
import styles from "./Menu.module.css";

export type MenuEntry =
  | {
      label: string;
      onSelect: () => void;
      icon?: ReactNode;
      tone?: "danger";
      disabled?: boolean;
    }
  | { separator: true };

export interface MenuProps {
  /** Accessible name of the trigger, e.g. "More actions for Jollof Rice". */
  label: string;
  /** What the trigger shows; an icon-only trigger uses `label` as its name. */
  trigger: ReactNode;
  iconOnly?: boolean;
  items: ReadonlyArray<MenuEntry>;
  align?: "start" | "end";
  className?: string;
}

/**
 * A menu button (WAI-ARIA menu pattern): Enter, Space or ArrowDown opens it with
 * focus on the first item; arrows, Home and End move; Escape closes and returns
 * focus to the trigger; Tab and outside clicks close it. Positioned `fixed` so
 * tables never clip it.
 */
export function Menu({ label, trigger, iconOnly = false, items, align = "end", className }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusFirst = useRef<"first" | "last">("first");
  const menuId = useId();
  const { shown, leaving } = usePresence(open);

  function itemButtons(): HTMLButtonElement[] {
    return Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
  }

  function openMenu(focus: "first" | "last") {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      setPosition(
        align === "end"
          ? { top: rect.bottom + 4, right: Math.max(8, window.innerWidth - rect.right) }
          : { top: rect.bottom + 4, left: Math.max(8, rect.left) },
      );
    }
    focusFirst.current = focus;
    setOpen(true);
  }

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open) return;
    // No room below the trigger (a row near the bottom of the window): open upwards.
    // Its size without the opening motion, which starts a little higher and smaller.
    const menu = menuRef.current;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (menu && rect && rect.bottom + 4 + menu.offsetHeight > window.innerHeight - 8) {
      const top = rect.top - menu.offsetHeight - 4;
      if (top >= 8) setPosition((p) => ({ ...p, top }));
    }
    // Wider than the room on its side (a phone): keep it inside the window.
    if (menu && rect) {
      const left =
        align === "end" ? Math.min(rect.right, window.innerWidth - 8) - menu.offsetWidth : Math.max(8, rect.left);
      if (left < 8) setPosition((p) => ({ top: p.top, left: 8 }));
      else if (left + menu.offsetWidth > window.innerWidth - 8) setPosition((p) => ({ top: p.top, right: 8 }));
    }
    const buttons = itemButtons();
    (focusFirst.current === "first" ? buttons[0] : buttons[buttons.length - 1])?.focus();
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    }
    // A scroll that ended just before the click reports after the menu opens, so only
    // a trigger that has really moved closes it.
    const openedAt = triggerRef.current?.getBoundingClientRect();
    function onViewportChange() {
      const now = triggerRef.current?.getBoundingClientRect();
      if (openedAt && now && now.top === openedAt.top && now.left === openedAt.left) return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open]);

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = itemButtons();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    switch (event.key) {
      case "ArrowDown":
        next = buttons[(index + 1) % buttons.length];
        break;
      case "ArrowUp":
        next = buttons[(index - 1 + buttons.length) % buttons.length];
        break;
      case "Home":
        next = buttons[0];
        break;
      case "End":
        next = buttons[buttons.length - 1];
        break;
      case "Escape":
        event.preventDefault();
        close(true);
        return;
      case "Tab":
        setOpen(false);
        return;
      default:
        return;
    }
    event.preventDefault();
    next?.focus();
  }

  return (
    <span className={cx(styles.wrap, className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        className={cx(buttonStyles.button, buttonStyles.ghost, iconOnly && buttonStyles.iconButton)}
        onClick={() => (open ? close(false) : openMenu("first"))}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu(event.key === "ArrowDown" ? "first" : "last");
          }
        }}
      >
        <span className={cx(buttonStyles.icon, !iconOnly && styles.trigger)} aria-hidden={iconOnly || undefined}>
          {trigger}
        </span>
      </button>
      {shown ? (
        <div
          {...leaving}
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className={styles.menu}
          data-align={align}
          style={{ top: position.top, left: position.left, right: position.right }}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) =>
            "separator" in item ? (
              <hr key={`sep-${index}`} className={styles.separator} />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={item.disabled}
                className={cx(styles.item, item.tone === "danger" && styles.danger)}
                onClick={() => {
                  close(true);
                  item.onSelect();
                }}
              >
                {item.icon ? (
                  <span className={styles.icon} aria-hidden="true">
                    {item.icon}
                  </span>
                ) : null}
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </span>
  );
}
