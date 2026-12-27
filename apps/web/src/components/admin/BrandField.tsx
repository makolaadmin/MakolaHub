"use client";

import { useId, useRef, useState } from "react";
import { Check, Plus } from "lucide-react";
import { Input } from "@makola/ui";
import own from "./brands.module.css";

/** Suggestions listed at once; typing narrows them. */
const MOST = 8;

/**
 * A product's Brand box (ADR-150): type to find one, or to add a new one, which joins the list
 * when the product is saved. The box holds plain text, so the form sends what it shows.
 */
export function BrandField({ brands, initial }: { brands: readonly string[]; initial: string }) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  /** The row the arrows are on; -1 is the box itself. */
  const [at, setAt] = useState(-1);
  /** Opened without typing, it lists every brand, not only the one already chosen. */
  const [typed, setTyped] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const text = value.trim().replace(/\s+/g, " ");
  const words = typed ? text.toLowerCase() : "";
  const found = brands
    .filter((b) => b.toLowerCase().includes(words))
    // Names that start with it first; the list is already A to Z.
    .sort((a, b) => Number(b.toLowerCase().startsWith(words)) - Number(a.toLowerCase().startsWith(words)))
    .slice(0, words ? MOST : undefined);
  const isNew = typed && text !== "" && !brands.some((b) => b.toLowerCase() === text.toLowerCase());
  const rows = [...found, ...(isNew ? [text] : [])];
  const shown = open && rows.length > 0;

  const close = () => {
    setOpen(false);
    setAt(-1);
  };
  const choose = (name: string) => {
    setValue(name);
    setTyped(false);
    close();
  };
  const move = (to: number) => {
    setOpen(true);
    setAt(to);
    document.getElementById(`${id}-${to}`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div
      className={own.box}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <Input
        ref={input}
        name="brand"
        value={value}
        maxLength={80}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setValue(e.target.value);
          setTyped(true);
          setOpen(true);
          setAt(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            if (rows.length > 0) move(!shown ? 0 : Math.max(0, Math.min(rows.length - 1, at + step)));
          } else if (e.key === "Enter" && shown && at >= 0) {
            // Chooses the row; it does not send the form.
            e.preventDefault();
            choose(rows[at]!);
          } else if (e.key === "Escape" && shown) {
            e.stopPropagation();
            close();
          }
        }}
      />
      <ul id={`${id}-list`} role="listbox" aria-label="Brands" className={own.list} hidden={!shown}>
        {rows.map((name, i) => {
          const adding = isNew && i === rows.length - 1;
          const chosen = !adding && name.toLowerCase() === text.toLowerCase();
          return (
            <li
              key={adding ? "new" : name}
              id={`${id}-${i}`}
              role="option"
              aria-selected={chosen}
              data-at={i === at || undefined}
              // The box keeps the focus, so a press is not a blur.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                choose(name);
                input.current?.focus();
              }}
            >
              <span>{adding ? `Add “${name}”` : name}</span>
              {adding ? <Plus aria-hidden="true" /> : chosen ? <Check aria-hidden="true" /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
