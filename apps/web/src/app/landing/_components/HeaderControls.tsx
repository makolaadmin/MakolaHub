"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { searchItems, type SearchItem } from "@/lib/catalogue/search";
import { header } from "../content";
import { SearchIcon } from "./icons";
import styles from "../landing.module.css";

type Items = readonly SearchItem[] | "loading" | "failed";

/** A page of matches is plenty; more words narrow it. */
const MOST = 40;

/**
 * The landing search (UI_UX §2.10): everything sold online, not just the favorites on
 * the page. The bar lifts and the page dims while it is in use; matches pop open under
 * it as you type. Enter or the arrow keys go to the matches, Escape closes.
 */
export function SearchForm({ menuUrl }: { menuUrl: string }) {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Items>("loading");
  const asked = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // The catalogue is asked for once, when the search is first used; again after a failure.
  const load = async () => {
    if (asked.current) return;
    asked.current = true;
    try {
      const response = await fetch("/api/search");
      if (!response.ok) throw new Error(String(response.status));
      setItems(((await response.json()) as { items: SearchItem[] }).items);
    } catch {
      asked.current = false;
      setItems("failed");
    }
  };

  // A press anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    const onPress = (event: PointerEvent) => {
      if (!form.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, [open]);

  const typed = term.trim() !== "";
  const found = typeof items === "string" ? [] : searchItems(items, term);
  const links = () => [...(form.current?.querySelectorAll<HTMLAnchorElement>("a") ?? [])];

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      input.current?.focus();
      setOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const all = links();
      if (all.length === 0) return;
      event.preventDefault();
      const at = all.indexOf(document.activeElement as HTMLAnchorElement);
      const to = at + (event.key === "ArrowDown" ? 1 : -1);
      if (to < 0) input.current?.focus();
      else all[Math.min(to, all.length - 1)]?.focus();
    }
  };

  return (
    <>
      {open ? <div className={styles.searchDim} aria-hidden="true" /> : null}
      <form
        ref={form}
        className={styles.search}
        role="search"
        data-open={open ? "" : undefined}
        onSubmit={(event) => {
          event.preventDefault();
          setOpen(true);
          // To the first match (a phone's keyboard closes and shows them all).
          if (typed) links()[0]?.focus();
          else input.current?.focus();
        }}
        onFocus={() => void load()}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={onKeyDown}
      >
        <input
          ref={input}
          type="search"
          placeholder={header.searchPlaceholder}
          aria-label={header.searchLabel}
          autoComplete="off"
          enterKeyHint="search"
          value={term}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
          }}
        />
        {term ? (
          <button
            type="button"
            className={styles.searchClear}
            aria-label="Clear search"
            onClick={() => {
              setTerm("");
              input.current?.focus();
            }}
          >
            <X aria-hidden="true" />
          </button>
        ) : null}
        <button type="submit" className={styles.searchGo} aria-label="Search">
          <SearchIcon />
        </button>
        <span className={styles.srOnly} role="status">
          {open && typed && found.length > 0 ? `${found.length} found` : ""}
        </span>

        {open && typed ? (
          <div className={styles.results}>
            {found.length > 0 ? (
              <ul aria-label="Search results">
                {found.slice(0, MOST).map((item) => (
                  <li key={item.id}>
                    <a href={item.href} data-division={item.division}>
                      <span className={styles.resultPhoto} aria-hidden="true">
                        {item.imageUrl ? (
                          // Storage images are already sized (900px WebP).
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.imageUrl} alt="" width={48} height={48} loading="lazy" />
                        ) : (
                          item.name.charAt(0)
                        )}
                      </span>
                      <span className={styles.resultName}>
                        {item.name}
                        <small>{item.division === "kitchen" ? "Kitchen" : "Store"}</small>
                      </span>
                      <span className={styles.resultPrice}>{item.price}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : items === "loading" ? (
              <p role="status">Searching…</p>
            ) : (
              <p role="status">
                {items === "failed" ? "Search is not available right now." : "Nothing found."}{" "}
                <a href={menuUrl}>See the full menu</a>
              </p>
            )}
          </div>
        ) : null}
      </form>
    </>
  );
}
