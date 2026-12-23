"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DivisionCode } from "@makola/config";
import { Button, Dialog } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import styles from "./admin.module.css";
import { useDivision } from "./useDivision";

/**
 * Kitchen and Store tabs, on a page whose settings are each division's own (Business, Ordering,
 * Categories, Promotions; ADR-093). Each tab is the same page of the other division
 * (`/kitchen/hours`, `/store/hours`), which checks access again. Nothing for staff who see one.
 */
export function DivisionTabs({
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
  const [going, setGoing] = useState<DivisionCode | null>(null);
  const [asking, setAsking] = useState<DivisionCode | null>(null);
  if (divisions.length < 2) return null;
  const chosen = going ?? code;
  return (
    <>
      <nav className={styles.divisionTabs} aria-label="Kitchen or Store">
        {divisions.map((d) => (
          <Link
            key={d}
            href={`/${d}/${page}`}
            aria-current={d === chosen ? "page" : undefined}
            onNavigate={(event) => {
              if (d === code) return;
              if (unsaved) {
                event.preventDefault();
                setAsking(d);
              } else setGoing(d);
            }}
          >
            {DIVISION_WORDS[d].name}
          </Link>
        ))}
      </nav>
      {asking ? (
        <Dialog
          open
          onClose={() => setAsking(null)}
          title="Leave without saving?"
          footer={
            <>
              <Button onClick={() => setAsking(null)}>Stay</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setGoing(asking);
                  setAsking(null);
                  router.push(`/${asking}/${page}`);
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
