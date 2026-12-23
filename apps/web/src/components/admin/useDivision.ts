"use client";

import { usePathname } from "next/navigation";
import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS, type DivisionWords } from "@/lib/admin/division";
import { divisionOfPath } from "./admin-nav";

/** The division of the Admin page shown (`/kitchen/...` or `/store/...`), its words and its links. */
export function useDivision(): {
  readonly code: DivisionCode;
  readonly words: DivisionWords;
  /** A page of this division: `path("/products")` is "/store/products" in the Store. */
  readonly path: (page: string) => string;
} {
  const code = divisionOfPath(usePathname()) ?? "kitchen";
  return { code, words: DIVISION_WORDS[code], path: (page) => `/${code}${page}` };
}
