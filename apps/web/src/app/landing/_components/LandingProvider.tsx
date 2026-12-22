"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { FilterKey } from "../content";

interface LandingState {
  active: FilterKey;
  term: string;
  setTerm: (term: string) => void;
  /** Sets the filter and scrolls to the products (filter pills). */
  filterAndShow: (filter: FilterKey) => void;
  /** Clears the filter and search ("View all products", "Shop all"). */
  reset: () => void;
  showProducts: () => void;
}

const LandingContext = createContext<LandingState | null>(null);

export function useLanding(): LandingState {
  const value = useContext(LandingContext);
  if (!value) throw new Error("useLanding must be used inside <LandingProvider>");
  return value;
}

function scrollToProducts() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("products")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
}

/**
 * Product filtering and search on the landing page. There are no cart actions
 * here: a product card opens the product's page on its division's site, and the
 * header shows the global cart (ADR-049).
 */
export function LandingProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<FilterKey>("All");
  const [term, setTerm] = useState("");

  const value = useMemo<LandingState>(
    () => ({
      active,
      term,
      setTerm,
      filterAndShow: (filter) => {
        setActive(filter);
        scrollToProducts();
      },
      reset: () => {
        setActive("All");
        setTerm("");
      },
      showProducts: scrollToProducts,
    }),
    [active, term],
  );

  return <LandingContext.Provider value={value}>{children}</LandingContext.Provider>;
}
