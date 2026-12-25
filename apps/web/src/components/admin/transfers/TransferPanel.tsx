"use client";

import { useEffect, useState, useTransition } from "react";
import { Button, Money } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { formatQuantity } from "@/lib/admin/stock";
import { openTransfer, undoTransfer } from "@/lib/admin/transfer-actions";
import { lineCents, routeLabel, transferCents, type Transfer, type TransferRow } from "@/lib/admin/transfers";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./transfers.module.css";

/**
 * One transfer (ADR-119): what moved, who moved it and what it cost; and undoing it, in the same
 * panel. The list's row gives the header, so it is right while the lines load.
 */
export function TransferPanel({
  row,
  load = openTransfer,
  timeZone,
  onClose,
  onUndone,
}: {
  row: Pick<TransferRow, "id" | "from" | "to" | "at" | "who">;
  /** Reads the transfer; the list passes one that may have started on hover. */
  load?: (id: string) => Promise<Transfer | null>;
  timeZone: string;
  onClose: () => void;
  onUndone: () => void;
}) {
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  const id = row.id;

  useEffect(() => {
    let live = true;
    load(id).then(
      (found) => {
        if (!live) return;
        if (found) setTransfer(found);
        else setFailed(true);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [id, load]);

  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const stamp = (at: string, who: string) => [when.format(new Date(at)), who].filter(Boolean).join(" · ");

  if (!transfer) {
    return (
      <SidePanel
        className={styles.panel}
        title={routeLabel(row)}
        description={stamp(row.at, row.who)}
        onClose={onClose}
      >
        {failed ? (
          <p className={styles.quiet} role="alert">
            This transfer could not be loaded.
          </p>
        ) : (
          <PanelSection title="Items">
            <ul className={`${styles.moved} ${styles.ghost}`} aria-busy="true" aria-label="Loading the items">
              {[0, 1].map((n) => (
                <li key={n}>
                  <span />
                  <span />
                </li>
              ))}
            </ul>
          </PanelSection>
        )}
      </SidePanel>
    );
  }

  const from = DIVISION_WORDS[transfer.from].name;
  const to = DIVISION_WORDS[transfer.to].name;
  if (asking) {
    return (
      <SidePanel
        key="undo"
        className={styles.panel}
        title="Undo this transfer?"
        onClose={onClose}
        dismissOnBackdrop={!pending}
        error={error}
        footer={
          <>
            <Button onClick={() => setAsking(false)} disabled={pending}>
              Back
            </Button>
            <Button
              variant="primary"
              pending={pending}
              pendingLabel="Undoing…"
              onClick={() =>
                begin(async () => {
                  const result = await undoTransfer(id);
                  if (result.ok) onUndone();
                  else setError(result.error);
                })
              }
            >
              Undo transfer
            </Button>
          </>
        }
      >
        <p className={styles.ask}>
          Everything goes back to the {from}
          {transfer.lines.some((l) => l.added) ? `, and comes off the ${to}'s stock` : ""}.
        </p>
      </SidePanel>
    );
  }

  const total = transferCents(transfer.lines);
  const priced = transfer.lines.some((l) => l.unitCostCents !== null);
  return (
    <SidePanel
      className={styles.panel}
      title={routeLabel(transfer)}
      description={stamp(transfer.at, transfer.who)}
      onClose={onClose}
      footer={
        <>
          {transfer.canUndo ? (
            <Button className={styles.first} onClick={() => setAsking(true)}>
              Undo
            </Button>
          ) : null}
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      {transfer.undoneAt ? (
        <p className={styles.quiet}>Undone {stamp(transfer.undoneAt, transfer.undoneBy)}. The stock went back.</p>
      ) : null}
      <PanelSection title="Items">
        <ul className={styles.moved} aria-label="Items moved">
          {transfer.lines.map((line) => {
            const cost = lineCents(line);
            return (
              <li key={line.variantId}>
                <span className={styles.name}>
                  {line.name}
                  <small>
                    {[line.size, line.added ? `Added to the ${to}` : `Used by the ${to}`].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <span>{formatQuantity(line.quantity, line.unit)}</span>
                {priced ? <span className={styles.cost}>{cost === null ? "—" : <Money cents={cost} />}</span> : null}
              </li>
            );
          })}
        </ul>
        {total === null ? null : (
          <p className={styles.sum}>
            <span>Cost</span>
            <Money cents={total} />
          </p>
        )}
      </PanelSection>
      {transfer.note ? (
        <PanelSection title="Note">
          <p className={styles.note}>{transfer.note}</p>
        </PanelSection>
      ) : null}
    </SidePanel>
  );
}
