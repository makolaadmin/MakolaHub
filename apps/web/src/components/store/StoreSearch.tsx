"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { searchItems, type SearchItem } from "@/lib/catalogue/search";
import { SearchIcon } from "@/app/landing/_components/icons";
import landing from "@/app/landing/landing.module.css";

type Items = readonly SearchItem[] | "loading" | "failed";

/** Matches shown under the bar; Enter opens every match on the search page. */
const MOST = 8;

/**
 * The Store's search (ADR-101): the landing page's search bar, for groceries only.
 * Matches pop open as you type; Enter (or the button) opens the search page with
 * every match, sort and filters. The catalogue is fetched once, so what people type
 * is only sent when they ask for the results page.
 */
export function StoreSearch({ initial = "" }: { initial?: string }) {
  const [term, setTerm] = useState(initial);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Items>("loading");
  const asked = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = async () => {
    if (asked.current) return;
    asked.current = true;
    try {
      const response = await fetch("/api/search");
      if (!response.ok) throw new Error(String(response.status));
      const all = ((await response.json()) as { items: SearchItem[] }).items;
      setItems(all.filter((item) => item.division === "store"));
    } catch {
      asked.current = false;
      setItems("failed");
    }
  };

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
      {open && typed ? <div className={landing.searchDim} aria-hidden="true" /> : null}
      <form
        ref={form}
        className={landing.search}
        role="search"
        action="/search"
        data-open={open && typed ? "" : undefined}
        onSubmit={(event) => {
          if (!typed) {
            event.preventDefault();
            input.current?.focus();
          }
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
          name="q"
          maxLength={80}
          placeholder="Search groceries"
          aria-label="Search groceries"
          autoComplete="off"
          enterKeyHint="search"
          value={term}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
          }}
        />
        {term ? (
          <button
            type="button"
            className={landing.searchClear}
            aria-label="Clear search"
            onClick={() => {
              setTerm("");
              input.current?.focus();
            }}
          >
            <X aria-hidden="true" />
          </button>
        ) : null}
        <button type="submit" className={landing.searchGo} aria-label="Search">
          <SearchIcon />
        </button>
        <span className={landing.srOnly} role="status">
          {open && typed && found.length > 0 ? `${found.length} found` : ""}
        </span>

        {open && typed ? (
          <div className={landing.results}>
            {found.length > 0 ? (
              <ul aria-label="Search results">
                {found.slice(0, MOST).map((item) => (
                  <li key={item.id}>
                    <a href={item.href}>
                      <span className={landing.resultPhoto} aria-hidden="true">
                        {item.imageUrl ? (
                          // Storage images are already sized (900px WebP).
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.imageUrl} alt="" width={48} height={48} loading="lazy" />
                        ) : (
                          item.name.charAt(0)
                        )}
                      </span>
                      <span className={landing.resultName}>{item.name}</span>
                      <span className={landing.resultPrice}>{item.price}</span>
                    </a>
                  </li>
                ))}
                {found.length > MOST ? (
                  <li>
                    <a href={`/search?q=${encodeURIComponent(term.trim())}`}>
                      <span className={landing.resultName}>See all {found.length} results</span>
                    </a>
                  </li>
                ) : null}
              </ul>
            ) : items === "loading" ? (
              <p role="status">Searching…</p>
            ) : (
              <p role="status">
                {items === "failed" ? "Search is not available right now." : "Nothing found."}{" "}
                <a href="/shop">See all groceries</a>
              </p>
            )}
          </div>
        ) : null}
      </form>
    </>
  );
}
