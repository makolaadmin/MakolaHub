"use client";

import { useState } from "react";
import type { CatalogueVariant, ModifierGroup } from "@/lib/catalogue/catalogue";
import { formatCents } from "@/lib/catalogue/paths";
import { cartRequest } from "./cart-client";
import styles from "./storefront.module.css";

interface Props {
  readonly offeringId: string;
  readonly variants: readonly CatalogueVariant[];
  readonly modifierGroups: readonly ModifierGroup[];
}

/**
 * Choose a variant and options, then add to the global cart. The prices shown
 * here are for display; the server prices the cart itself (ADR-049).
 */
export function AddToCart({ offeringId, variants, modifierGroups }: Props) {
  const sellable = variants.filter((v) => v.soldBy === "unit");
  const [variantId, setVariantId] = useState(
    (sellable.find((v) => v.isDefault && v.isAvailable) ?? sellable.find((v) => v.isAvailable))?.variantId ?? "",
  );
  const [selected, setSelected] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      modifierGroups.map((g) => [
        g.id,
        g.options
          .filter((o) => o.isDefault)
          .slice(0, g.maxSelect)
          .map((o) => o.id),
      ]),
    ),
  );
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const variant = sellable.find((v) => v.variantId === variantId);
  const chosen = Object.values(selected).flat();
  const unitCents =
    (variant?.priceCents ?? 0) +
    modifierGroups
      .flatMap((g) => g.options)
      .filter((o) => chosen.includes(o.id))
      .reduce((sum, o) => sum + o.priceDeltaCents, 0);

  if (sellable.length === 0) {
    return <p className={styles.storeOnly}>Sold by weight at the counter. Visit the store to buy this item.</p>;
  }

  const toggle = (group: ModifierGroup, optionId: string) => {
    setSelected((current) => {
      const now = current[group.id] ?? [];
      if (group.maxSelect === 1) return { ...current, [group.id]: [optionId] };
      return {
        ...current,
        [group.id]: now.includes(optionId)
          ? now.filter((id) => id !== optionId)
          : now.length < group.maxSelect
            ? [...now, optionId]
            : now,
      };
    });
  };

  const add = async () => {
    setBusy(true);
    setStatus(null);
    const result = await cartRequest({
      action: "add",
      offeringId,
      variantId,
      quantity,
      modifierIds: Object.values(selected).flat(),
    });
    setBusy(false);
    setStatus(result.ok ? { kind: "ok", text: "Added to your cart." } : { kind: "error", text: result.message });
  };

  return (
    <form
      className={styles.buy}
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      {sellable.length > 1 && (
        <fieldset className={styles.choice}>
          <legend>Size</legend>
          <div className={styles.options}>
            {sellable.map((v) => (
              <label key={v.variantId} className={styles.option} data-checked={v.variantId === variantId}>
                <input
                  type="radio"
                  name="variant"
                  value={v.variantId}
                  checked={v.variantId === variantId}
                  disabled={!v.isAvailable}
                  onChange={() => setVariantId(v.variantId)}
                />
                <span>{v.name}</span>
                <span className={styles.optionPrice}>{formatCents(v.priceCents)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {modifierGroups.map((group) => (
        <fieldset key={group.id} className={styles.choice}>
          <legend>
            {group.name}
            <span className={styles.rule}>
              {group.minSelect > 0 ? "Required" : "Optional"}
              {group.maxSelect > 1 ? ` · up to ${group.maxSelect}` : ""}
            </span>
          </legend>
          <div className={styles.options}>
            {group.options.map((o) => {
              const checked = (selected[group.id] ?? []).includes(o.id);
              return (
                <label key={o.id} className={styles.option} data-checked={checked}>
                  <input
                    type={group.maxSelect === 1 ? "radio" : "checkbox"}
                    name={group.id}
                    value={o.id}
                    checked={checked}
                    onChange={() => toggle(group, o.id)}
                  />
                  <span>{o.name}</span>
                  {o.priceDeltaCents > 0 && (
                    <span className={styles.optionPrice}>+{formatCents(o.priceDeltaCents)}</span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className={styles.buyRow}>
        <div className={styles.qty} role="group" aria-label="Quantity">
          <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
            −
          </button>
          <output aria-live="polite">{quantity}</output>
          <button type="button" onClick={() => setQuantity((q) => Math.min(99, q + 1))} aria-label="Increase quantity">
            +
          </button>
        </div>
        <button type="submit" className={styles.addButton} disabled={busy || !variant}>
          Add to cart · {formatCents(unitCents * quantity)}
        </button>
      </div>
      {status && (
        <p className={status.kind === "ok" ? styles.added : styles.failed} role="status">
          {status.text}
        </p>
      )}
    </form>
  );
}
