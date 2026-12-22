"use client";

import { header } from "../content";
import { SearchIcon } from "./icons";
import { useLanding } from "./LandingProvider";
import styles from "../landing.module.css";

export function SearchForm() {
  const { term, setTerm, showProducts } = useLanding();
  return (
    <form
      className={styles.search}
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        showProducts();
      }}
    >
      <input
        type="search"
        placeholder={header.searchPlaceholder}
        aria-label={header.searchLabel}
        autoComplete="off"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
      />
      <button type="submit" aria-label="Search">
        <SearchIcon />
      </button>
    </form>
  );
}
