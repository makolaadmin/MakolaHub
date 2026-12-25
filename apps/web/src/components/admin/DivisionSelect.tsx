"use client";

import { startTransition, useOptimistic, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, Dialog } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import styles from "./admin.module.css";
import { useDivision } from "./useDivision";

/**
 * Kitchen or Store, in the title row of a page whose settings are each division's own (Opening hours,
 * Ordering; ADR-093): a dropdown like the lists' filter, not a switch (owner,
 * 2026-12-23). Each choice is the same page of the other division (`/kitchen/hours`,
 * `/store/hours`), which checks access again. Nothing for staff who see one.
 */
export function DivisionSelect({
  divisions,
  page,
  unsaved = false,
}: {
  divisions: readonly DivisionCode[];
  /** The page's address after the division, with its query. */
  page: string;
  /** Changes on this page would be lost: ask before leaving it. */
  unsaved?: boolean;
}) {
  const router = useRouter();
  const { code, words } = useDivision();
  // The choice shows at once; the other division's page follows and starts afresh.
  const [shown, setShown] = useOptimistic(code);
  const [asking, setAsking] = useState<DivisionCode | null>(null);
  if (divisions.length < 2) return null;

  const go = (next: DivisionCode) =>
    startTransition(() => {
      setShown(next);
      router.push(`/${next}/${page}`);
    });

  return (
    <>
      <span className={styles.filterSelect}>
        <select
          value={shown}
          aria-label="Kitchen or Store"
          onChange={(event) => {
            const next = event.target.value as DivisionCode;
            if (unsaved) setAsking(next);
            else go(next);
          }}
        >
          {divisions.map((d) => (
            <option key={d} value={d}>
              {DIVISION_WORDS[d].name}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" />
      </span>
      {asking ? (
        <Dialog
          open
          size="sm"
          onClose={() => setAsking(null)}
          title="Leave without saving?"
          footer={
            <>
              <Button onClick={() => setAsking(null)}>Stay</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setAsking(null);
                  go(asking);
                }}
              >
                Leave
              </Button>
            </>
          }
        >
          <p>Your changes to the {words.name} are not saved.</p>
        </Dialog>
      ) : null}
    </>
  );
}
