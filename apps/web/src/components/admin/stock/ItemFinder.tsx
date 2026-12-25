"use client";

import { useId, useState } from "react";
import { Search } from "lucide-react";
import { Field, Input } from "@makola/ui";
import { itemByCode, matchItems } from "@/lib/admin/deliveries";
import type { StockItem } from "@/lib/admin/stock";
import styles from "./receive.module.css";

/** Finds an item by name, or by its barcode from a scanner, and offers anything else by name, unless `stockOnly`. */
export function ItemFinder({
  input,
  items,
  problem,
  stockOnly = false,
  onAdd,
}: {
  input: React.RefObject<HTMLInputElement | null>;
  items: readonly StockItem[];
  problem: string | undefined;
  /** Only what the stock list has: something else has no count to change. */
  stockOnly?: boolean;
  onAdd: (item: StockItem | null, name: string, scanned: boolean) => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const text = query.trim().replace(/\s+/g, " ");
  const found = matchItems(items, text);
  // A number is a code nobody knows, not something's name.
  const byName =
    !stockOnly &&
    text.length > 1 &&
    !/^\d+$/.test(text) &&
    !found.some((i) => i.name.toLowerCase() === text.toLowerCase());
  const options: ReadonlyArray<StockItem | null> = [...found, ...(byName ? [null] : [])];
  const open = text !== "" && (options.length > 0 || stockOnly || /^\d{4,}$/.test(text));
  const active = Math.min(at, options.length - 1);

  const pick = (item: StockItem | null, scanned = false) => {
    onAdd(item, item?.name ?? text.slice(0, 120), scanned);
    setQuery("");
    setAt(0);
  };
  return (
    <div className={styles.finder}>
      <Field label="Add an item" error={problem}>
        <Input
          ref={input}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && options.length ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="Name or barcode"
          leadingIcon={<Search />}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onBlur={() => setAt(0)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (options.length) setAt((active + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              const coded = itemByCode(items, query);
              if (coded) pick(coded, true);
              else if (options.length) pick(options[active]!);
            } else if (e.key === "Escape" && query) {
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              setQuery("");
            }
          }}
        />
      </Field>
      {open ? (
        <div className={styles.found}>
          {options.length ? (
            <ul role="listbox" id={listId} aria-label="Items">
              {options.map((item, i) => (
                <li
                  key={item?.variantId ?? "name"}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  // The field keeps the focus until the choice is made.
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerMove={() => setAt(i)}
                  onClick={() => pick(item)}
                >
                  {item ? item.name : `Add “${text}”`}
                  <small>{item ? item.size : "Not in stock list"}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p>{/^\d{4,}$/.test(text) ? "No item has this barcode" : "Not in stock list"}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
