"use client";

import { usePathname } from "next/navigation";
import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS, type DivisionWords } from "@/lib/admin/division";
import { divisionOfPath } from "./admin-nav";

/** The division of the Admin page shown (`/kitchen/...` or `/store/...`), and its words. */
export function useDivision(): {
  readonly code: DivisionCode;
  readonly words: DivisionWords;
} {
  const code = divisionOfPath(usePathname()) ?? "kitchen";
  return { code, words: DIVISION_WORDS[code] };
}
