"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, Field, Input, Notice, OptionTile, Textarea } from "@makola/ui";
import type { AdminFlashTone } from "@/components/admin/AdminFlash";
import { parsePercent, percentInput, percentLabel, type TaxCategoryRate, type TaxRates } from "@/lib/admin/tax";
import { saveTaxRate } from "@/lib/admin/tax-actions";
import styles from "./settings.module.css";

/**
 * Admin → Business → Sales tax (migration 0060), for the admin only: one row per tax
 * category with the rate charged now, since when, and whether the accountant confirmed
 * it. A new rate applies from now on; past orders keep the rate they were charged.
 */
export function SalesTax({ tax, flash }: { tax: TaxRates; flash: (message: string, tone?: AdminFlashTone) => void }) {
  const [editing, setEditing] = useState<TaxCategoryRate | null>(null);
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: tax.timezone,
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <section className={styles.card} aria-labelledby="tax-title">
      <div className={styles.cardHead}>
        <h2 id="tax-title">Sales tax</h2>
      </div>
      <ul className={styles.taxes}>
        {tax.categories.map((c) => (
          <li key={c.tax_category_id} className={styles.tax}>
            <span className={styles.taxName}>
              {c.name}
              {c.description ? <small>{c.description}</small> : null}
            </span>
            <span className={styles.taxRate}>
              {c.rate_bps === null ? "No rate" : percentLabel(c.rate_bps)}
              <small>
                {c.rate_bps === null
                  ? "Orders for these items are refused"
                  : c.since
                    ? `Since ${day.format(new Date(c.since))}`
                    : ""}
              </small>
            </span>
            <span>
              {c.rate_bps === null ? (
                <Badge tone="bad">Not set</Badge>
              ) : c.is_confirmed ? (
                <Badge tone="good">Confirmed</Badge>
              ) : (
                <Badge tone="warn">Not confirmed</Badge>
              )}
            </span>
            <Button size="sm" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>
              Edit
            </Button>
          </li>
        ))}
      </ul>
      {editing ? (
        <TaxRateDialog
          key={editing.tax_category_id}
          category={editing}
          onClose={() => setEditing(null)}
          onSaved={(label) => {
            setEditing(null);
            flash(`${editing.name}: ${label} saved.`);
          }}
        />
      ) : null}
    </section>
  );
}

function TaxRateDialog(props: { category: TaxCategoryRate; onClose: () => void; onSaved: (label: string) => void }) {
  const c = props.category;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [percent, setPercent] = useState(c.rate_bps === null ? "" : percentInput(c.rate_bps));
  const [confirmed, setConfirmed] = useState(c.is_confirmed);
  const [note, setNote] = useState(c.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const bps = parsePercent(percent);
  const problem = percent.trim() !== "" && bps === null ? "Enter a percent from 0 to 100, for example 8.25." : null;

  const save = () =>
    start(async () => {
      const result = await saveTaxRate({ categoryId: c.tax_category_id, percent, confirmed, note });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      router.refresh();
      props.onSaved(bps === null ? "rate" : percentLabel(bps));
    });

  return (
    <Dialog
      open
      size="sm"
      title={`Sales tax: ${c.name}`}
      description="A new rate applies to orders placed from now on. Past orders keep the rate they were charged."
      onClose={props.onClose}
      dismissOnBackdrop={false}
      footer={
        <>
          <Button onClick={props.onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="tax-rate" disabled={bps === null} pending={pending}>
            Save rate
          </Button>
        </>
      }
    >
      <form
        id="tax-rate"
        className={styles.dialogForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (bps !== null && !pending) save();
        }}
      >
        {error ? (
          <Notice tone="bad" live>
            {error}
          </Notice>
        ) : null}
        <Field label="Rate (%)" error={problem ?? undefined} required>
          <Input
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </Field>
        <OptionTile
          type="checkbox"
          label="Confirmed by our accountant"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <Field label="Note" optional>
          <Textarea value={note} maxLength={300} rows={2} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}
