"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Badge, Button, Dialog, Field, Input, Notice, OptionTile, Select, Textarea } from "@makola/ui";
import type { AdminFlashTone } from "@/components/admin/AdminFlash";
import { parsePercent, percentInput, percentLabel, type TaxCategoryRate, type TaxRates } from "@/lib/admin/tax";
import { createTaxCategory, deleteTaxCategory, renameTaxCategory, saveTaxRate } from "@/lib/admin/tax-actions";
import styles from "./settings.module.css";

type Flash = (message: string, tone?: AdminFlashTone) => void;

const products = (n: number) => `${n} product${n === 1 ? "" : "s"}`;

/**
 * Admin → Settings → Sales tax (migrations 0060 and 0087), for the admin only: one row per
 * tax category with how many products use it, the rate charged now and whether the
 * accountant confirmed it; since when is in its Edit dialog. The admin adds, renames and deletes categories. A new rate
 * applies from now on; past orders keep the rate they were charged.
 */
export function SalesTax({ tax, flash }: { tax: TaxRates; flash: Flash }) {
  const [editing, setEditing] = useState<TaxCategoryRate | "new" | null>(null);
  const [deleting, setDeleting] = useState<TaxCategoryRate | null>(null);
  const since = (c: TaxCategoryRate) =>
    c.since
      ? new Intl.DateTimeFormat("en-US", {
          timeZone: tax.timezone,
          month: "short",
          day: "numeric",
          year: "numeric",
        }).format(new Date(c.since))
      : null;

  return (
    <section className={styles.card} aria-labelledby="tax-title">
      <div className={styles.cardHead}>
        <h2 id="tax-title">Sales tax</h2>
        <Button size="sm" icon={<Plus aria-hidden="true" />} onClick={() => setEditing("new")}>
          Add category
        </Button>
      </div>
      <ul className={styles.taxes}>
        {tax.categories.map((c) => (
          <li key={c.tax_category_id} className={styles.tax}>
            <span>
              {c.name}
              <small>{products(c.products)}</small>
            </span>
            <span className={styles.taxRate}>{c.rate_bps === null ? "—" : percentLabel(c.rate_bps)}</span>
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
        <TaxCategoryDialog
          key={editing === "new" ? "new" : editing.tax_category_id}
          category={editing === "new" ? null : editing}
          since={editing === "new" ? null : since(editing)}
          canDelete={tax.categories.length > 1}
          onClose={() => setEditing(null)}
          onDelete={(c) => {
            setEditing(null);
            setDeleting(c);
          }}
          onSaved={(message) => {
            setEditing(null);
            flash(message);
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteTaxCategoryDialog
          key={deleting.tax_category_id}
          category={deleting}
          others={tax.categories.filter((c) => c.tax_category_id !== deleting.tax_category_id)}
          onClose={() => setDeleting(null)}
          onDeleted={(message) => {
            setDeleting(null);
            flash(message);
          }}
        />
      ) : null}
    </section>
  );
}

/** Adds a category (`category` null) or edits one: its name, description and rate. */
function TaxCategoryDialog(props: {
  category: TaxCategoryRate | null;
  /** The day the rate charged now started. */
  since: string | null;
  canDelete: boolean;
  onClose: () => void;
  onDelete: (c: TaxCategoryRate) => void;
  onSaved: (message: string) => void;
}) {
  const c = props.category;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(c?.name ?? "");
  const [description, setDescription] = useState(c?.description ?? "");
  const [percent, setPercent] = useState(c?.rate_bps == null ? "" : percentInput(c.rate_bps));
  const [confirmed, setConfirmed] = useState(c?.is_confirmed ?? false);
  const [note, setNote] = useState(c?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const bps = parsePercent(percent);
  const problem = percent.trim() !== "" && bps === null ? "Enter 0 to 100, for example 8.25" : null;
  const ready = bps !== null && name.trim() !== "";

  const save = () =>
    start(async () => {
      if (!c) {
        const result = await createTaxCategory({ name, description, percent, confirmed, note });
        if (!result.ok) return setError(result.error ?? "Something went wrong.");
        router.refresh();
        return props.onSaved(`${name.trim()} added at ${percentLabel(bps!)}.`);
      }
      if (name.trim() !== c.name || description.trim() !== (c.description ?? "")) {
        const renamed = await renameTaxCategory({ categoryId: c.tax_category_id, name, description });
        if (!renamed.ok) return setError(renamed.error ?? "Something went wrong.");
      }
      const result = await saveTaxRate({ categoryId: c.tax_category_id, percent, confirmed, note });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      router.refresh();
      props.onSaved(`${name.trim()}: ${percentLabel(bps!)} saved.`);
    });

  return (
    <Dialog
      open
      size="sm"
      title={c ? `Sales tax: ${c.name}` : "Add tax category"}
      description="A new rate applies to new orders only."
      onClose={props.onClose}
      dismissOnBackdrop={false}
      footer={
        <>
          {c && props.canDelete ? (
            <Button variant="danger" onClick={() => props.onDelete(c)} disabled={pending}>
              Delete
            </Button>
          ) : null}
          <Button onClick={props.onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="tax-rate" disabled={!ready} pending={pending}>
            {c ? "Save" : "Add category"}
          </Button>
        </>
      }
    >
      <form
        id="tax-rate"
        className={styles.dialogForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !pending) save();
        }}
      >
        {error ? (
          <Notice tone="bad" live>
            {error}
          </Notice>
        ) : null}
        <Field label="Name" required>
          <Input autoComplete="off" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="What it covers" optional>
          <Input
            autoComplete="off"
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <Field
          label="Rate (%)"
          hint={
            c?.rate_bps === null ? "Orders are refused until it has a rate." : props.since && `Since ${props.since}`
          }
          error={problem ?? undefined}
          required
        >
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
          label="Confirmed by accountant"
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

/** Deletes a category; a category in use asks which category its products move to. */
function DeleteTaxCategoryDialog(props: {
  category: TaxCategoryRate;
  others: readonly TaxCategoryRate[];
  onClose: () => void;
  onDeleted: (message: string) => void;
}) {
  const c = props.category;
  const router = useRouter();
  const [pending, start] = useTransition();
  const withRate = props.others.filter((o) => o.rate_bps !== null);
  const [moveTo, setMoveTo] = useState(withRate[0]?.tax_category_id ?? "");
  const [error, setError] = useState<string | null>(null);
  const used = c.products > 0;
  const target = props.others.find((o) => o.tax_category_id === moveTo);

  const remove = () =>
    start(async () => {
      const result = await deleteTaxCategory({ categoryId: c.tax_category_id, moveTo: used ? moveTo : null });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      router.refresh();
      props.onDeleted(
        used && target
          ? `${c.name} deleted. Its ${products(c.products)} now use ${target.name}.`
          : `${c.name} deleted.`,
      );
    });

  return (
    <Dialog
      open
      size="sm"
      title={`Delete ${c.name}?`}
      description="Past orders keep their tax."
      onClose={props.onClose}
      dismissOnBackdrop={false}
      footer={
        <>
          <Button onClick={props.onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="danger-solid" onClick={remove} disabled={used && !moveTo} pending={pending}>
            Delete category
          </Button>
        </>
      }
    >
      <div className={styles.dialogForm}>
        {error ? (
          <Notice tone="bad" live>
            {error}
          </Notice>
        ) : null}
        {used ? (
          withRate.length ? (
            <Field label={`Move its ${products(c.products)} to`} required>
              <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                {withRate.map((o) => (
                  <option key={o.tax_category_id} value={o.tax_category_id}>
                    {o.name} ({percentLabel(o.rate_bps!)})
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Notice tone="warn">Give another category a rate first.</Notice>
          )
        ) : null}
      </div>
    </Dialog>
  );
}
