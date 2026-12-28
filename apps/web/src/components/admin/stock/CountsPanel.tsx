"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, ClipboardList } from "lucide-react";
import { Badge, Button } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { formatChange, formatQuantity } from "@/lib/admin/stock";
import { decideStockCount, readStockCount } from "@/lib/admin/stock-actions";
import {
  differences,
  type StockCount,
  type StockCountHead,
  type StockCounts,
  type StockCountState,
} from "@/lib/admin/stock-counts";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { PanelSection, SidePanel } from "../SidePanel";
import { GhostChanges } from "./Ghost";
import styles from "./stock.module.css";

const STATE: Record<StockCountState, { label: string; tone: "good" | "warn" | "neutral" }> = {
  open: { label: "Counting", tone: "neutral" },
  waiting: { label: "To check", tone: "warn" },
  applied: { label: "In stock", tone: "good" },
  discarded: { label: "Discarded", tone: "neutral" },
  given_up: { label: "Given up", tone: "neutral" },
};

/**
 * Counts made on the stock tablet, over the Stock list (ADR-156): those to check first, then those
 * going on and the last ended. One opens in the same panel: what the system had, what was
 * counted and the difference, with Approve and Discard while it waits.
 */
export function CountsPanel({
  counts,
  both,
  open,
  timeZone,
  onOpen,
  onClose,
  onDecided,
}: {
  counts: StockCounts;
  /** The person sees both divisions, so a count says whose it is. */
  both: boolean;
  /** The count shown; null for the list. */
  open: string | null;
  timeZone: string;
  onOpen: (id: string | null) => void;
  onClose: () => void;
  onDecided: (message: string) => void;
}) {
  const router = useRouter();
  const [read, setRead] = useState<{ of: string; count?: StockCount; error?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<"approve" | "discard" | null>(null);
  const [pending, start] = useTransition();
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  useEffect(() => {
    if (!open) return;
    let live = true;
    readStockCount(open).then(
      (r) => live && setRead(r.ok ? { of: open, count: r.count } : { of: open, error: r.error }),
      () => live && setRead({ of: open, error: "The count could not be loaded." }),
    );
    return () => {
      live = false;
    };
  }, [open]);

  const shown = open && read?.of === open ? read : null;
  const count = shown?.count ?? null;
  const facts = (c: StockCountHead) =>
    [
      both && DIVISION_WORDS[c.division].name,
      c.finishedBy ?? c.startedBy,
      when.format(new Date(c.finishedAt ?? c.startedAt)),
    ]
      .filter(Boolean)
      .join(" · ");

  const decide = (how: "approve" | "discard") => {
    if (!count) return;
    setError(null);
    setDeciding(how);
    start(async () => {
      const result = await decideStockCount({ id: count.id, how });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      router.refresh();
      onDecided(how === "approve" ? "Count approved. The stock is up to date." : "Count discarded.");
    });
  };

  const group = (title: string, rows: readonly StockCountHead[]) =>
    rows.length ? (
      <PanelSection title={title}>
        <ul className={styles.counts}>
          {rows.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c.id)}>
                <span>
                  {c.items} {c.items === 1 ? "item" : "items"}
                  <small>{facts(c)}</small>
                </span>
                <Badge tone={STATE[c.state].tone}>{STATE[c.state].label}</Badge>
                <ChevronRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </PanelSection>
    ) : null;

  return (
    <SidePanel
      wide
      title={open ? "Stock count" : "Stock counts"}
      description={count ? facts(count) : undefined}
      onClose={onClose}
      busy={pending}
      error={error}
      footer={
        count?.canDecide ? (
          <>
            <Button
              disabled={pending && deciding !== "discard"}
              pending={pending && deciding === "discard"}
              pendingLabel="Discarding…"
              onClick={() => decide("discard")}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              disabled={pending && deciding !== "approve"}
              pending={pending && deciding === "approve"}
              pendingLabel="Approving…"
              onClick={() => decide("approve")}
            >
              Approve count
            </Button>
          </>
        ) : undefined
      }
    >
      {open ? (
        <>
          <button
            type="button"
            className={styles.countsBack}
            onClick={() => {
              setError(null);
              onOpen(null);
            }}
          >
            <ArrowLeft aria-hidden="true" />
            All counts
          </button>
          {shown === null ? (
            <GhostChanges count={8} />
          ) : !count ? (
            <p className={styles.historyEmpty} role="alert">
              {shown.error}
            </p>
          ) : (
            <section aria-label="Counted items">
              <p className={styles.countFacts}>
                <Badge tone={STATE[count.state].tone}>{STATE[count.state].label}</Badge>
                {differences(count.lines)}
                {count.decidedBy ? ` · ${count.decidedBy}` : ""}
              </p>
              <table className={`${adminStyles.table} ${styles.changes}`} aria-label="Counted items">
                <colgroup>
                  <col />
                  <col className={styles.colCount} />
                  <col className={styles.colCount} />
                  <col className={styles.colCount} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Expected</th>
                    <th scope="col">Counted</th>
                    <th scope="col">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {count.lines.map((l) => (
                    <tr key={l.variantId}>
                      <td>
                        <span className={styles.name}>{l.name}</span>
                        {l.size ? <span className={styles.size}>{l.size}</span> : null}
                        {l.countedBy ? <span className={styles.sub}>{l.countedBy}</span> : null}
                      </td>
                      <td className={adminStyles.muted}>
                        {l.expected === null ? "—" : formatQuantity(l.expected, l.unit)}
                      </td>
                      <td className={styles.qty}>{formatQuantity(l.counted, l.unit)}</td>
                      <td className={`${styles.qty} ${(l.change ?? 0) > 0 ? styles.plus : ""}`}>
                        {l.change ? formatChange(l.change, l.unit) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      ) : counts.waiting.length + counts.open.length + counts.ended.length === 0 ? (
        <EmptyList icon={<ClipboardList />}>No counts yet</EmptyList>
      ) : (
        <>
          {group("To check", counts.waiting)}
          {group("Going on", counts.open)}
          {group("Earlier", counts.ended)}
        </>
      )}
    </SidePanel>
  );
}
