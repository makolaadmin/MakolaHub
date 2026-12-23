"use client";

import { useRef, useState, type RefObject } from "react";
import { Button, Dialog, Field, Input, Money, OptionGroup, OptionTile, QuantityStepper, Textarea } from "@makola/ui";
import {
  formatWeight,
  lineCents,
  lineFor,
  MAX_LINE_QUANTITY,
  parseWeight,
  variantNowCents,
  weighedIn,
  type PosCartLine,
} from "@/lib/pos/cart";
import { formatCents } from "@/lib/catalogue/paths";
import type { PosItem, PosModifierGroup } from "@/lib/pos/types";
import { variantSellable } from "./catalogue";
import styles from "./options.module.css";

interface Props {
  /** The item being added, or the line being edited (with its item). */
  readonly target: { readonly item: PosItem; readonly line?: PosCartLine } | null;
  readonly onClose: () => void;
  readonly onSave: (line: PosCartLine, replacing?: string) => void;
  readonly onRemove: (key: string) => void;
}

function groupNote(group: PosModifierGroup, chosen: number): { text: string; tone: "neutral" | "good" | "bad" } {
  if (group.min_select > 0) {
    const text =
      group.min_select === group.max_select
        ? `Required · Choose ${group.min_select}`
        : `Required · Choose ${group.min_select}–${group.max_select}`;
    return { text, tone: chosen >= group.min_select ? "good" : "bad" };
  }
  return { text: group.max_select > 1 ? `Optional · Up to ${group.max_select}` : "Optional", tone: "neutral" };
}

/**
 * The item options dialog (UI_UX §3.4): variant, options, special instructions
 * and quantity (or the weight, for items sold by weight: ADR-088), then "Add to Order · $12.50". The price shown is the catalogue's;
 * the order's total always comes from the server.
 */
export function PosOptionsDialog({ target, onClose, onSave, onRemove }: Props) {
  const weightRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={target?.item.name ?? ""}
      size="wide"
      initialFocus={weightRef}
      className={styles.dialog}
    >
      {target ? (
        <Body
          key={target.line?.key ?? target.item.offering_id}
          {...target}
          weightRef={weightRef}
          onClose={onClose}
          onSave={onSave}
          onRemove={onRemove}
        />
      ) : null}
    </Dialog>
  );
}

function Body({
  item,
  line,
  weightRef,
  onSave,
  onRemove,
}: {
  /** The weight box takes the focus: with one price and no options, typing it is all there is to do. */
  weightRef: RefObject<HTMLInputElement | null>;
  item: PosItem;
  line?: PosCartLine;
  onClose: () => void;
  onSave: Props["onSave"];
  onRemove: Props["onRemove"];
}) {
  const sellable = item.variants.filter(variantSellable);
  const [variantId, setVariantId] = useState(
    () => line?.variantId ?? (sellable.find((v) => v.is_default) ?? sellable[0] ?? item.variants[0])!.variant_id,
  );
  const [chosen, setChosen] = useState<string[]>(
    () =>
      line?.modifierIds.slice() ??
      item.modifier_groups.flatMap((g) =>
        g.options
          .filter((o) => o.is_default)
          .slice(0, g.max_select)
          .map((o) => o.id),
      ),
  );
  const [note, setNote] = useState(line?.note ?? "");
  const [quantity, setQuantity] = useState(line?.quantity ?? 1);

  const variant = item.variants.find((v) => v.variant_id === variantId) ?? item.variants[0]!;
  const unit = weighedIn(variant);
  const [weightText, setWeightText] = useState(() => (line?.unit ? line.quantity.toFixed(2) : ""));
  const weight = parseWeight(weightText);
  const tooHeavy = unit !== null && weight !== null && variant.stock !== null && weight > variant.stock;

  const missing = item.modifier_groups.find(
    (g) => g.options.filter((o) => chosen.includes(o.id)).length < g.min_select,
  );
  const preview = lineFor({ item, variantId, modifierIds: chosen, note, quantity: unit ? (weight ?? 0) : quantity });
  const variantOk = sellable.some((v) => v.variant_id === variantId);

  const toggle = (group: PosModifierGroup, optionId: string) => {
    setChosen((current) => {
      const inGroup = group.options.map((o) => o.id);
      if (group.max_select === 1) return [...current.filter((id) => !inGroup.includes(id)), optionId];
      if (current.includes(optionId)) return current.filter((id) => id !== optionId);
      if (current.filter((id) => inGroup.includes(id)).length >= group.max_select) return current;
      return [...current, optionId];
    });
  };

  const ready = variantOk && !missing && (!unit || (weight !== null && !tooHeavy));
  const label = !variantOk
    ? "Sold out"
    : missing
      ? `Choose ${missing.name}`
      : unit && !weight
        ? "Enter the weight"
        : line
          ? "Update Order"
          : "Add to Order";

  return (
    <div className={styles.body}>
      {item.variants.length > 1 ? (
        <OptionGroup legend="Size" note="Required · Choose 1" noteTone="good">
          <div className={styles.tiles}>
            {item.variants.map((v) => (
              <OptionTile
                key={v.variant_id}
                type="radio"
                name="variant"
                label={v.name}
                aside={
                  <span>
                    <Money cents={variantNowCents(v)} />
                    {weighedIn(v) ? ` / ${weighedIn(v)}` : ""}
                  </span>
                }
                checked={variantId === v.variant_id}
                disabled={!variantSellable(v)}
                description={variantSellable(v) ? undefined : "Sold out"}
                onChange={() => setVariantId(v.variant_id)}
              />
            ))}
          </div>
        </OptionGroup>
      ) : null}

      {item.modifier_groups.map((group) => {
        const count = group.options.filter((o) => chosen.includes(o.id)).length;
        const note = groupNote(group, count);
        return (
          <OptionGroup key={group.id} legend={group.name} note={note.text} noteTone={note.tone}>
            <div className={styles.tiles}>
              {group.options.map((option) => (
                <OptionTile
                  key={option.id}
                  type={group.max_select === 1 ? "radio" : "checkbox"}
                  name={`group-${group.id}`}
                  label={option.name}
                  aside={
                    option.price_delta_cents > 0 ? (
                      <span>
                        +<Money cents={option.price_delta_cents} />
                      </span>
                    ) : (
                      <span className={styles.included}>Included</span>
                    )
                  }
                  checked={chosen.includes(option.id)}
                  onChange={() => toggle(group, option.id)}
                />
              ))}
            </div>
          </OptionGroup>
        );
      })}

      {unit ? (
        <Field
          label={`Weight · ${formatCents(preview.unitCents)} / ${unit}`}
          required
          className={styles.weightField}
          error={tooHeavy ? `Only ${formatWeight(variant.stock!, unit)} left.` : undefined}
        >
          <span className={styles.weight}>
            <Input
              ref={weightRef}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              maxLength={6}
              value={weightText}
              onChange={(e) => setWeightText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                // Focus goes back to the card on save: the same key press must not open it again.
                e.preventDefault();
                if (ready) onSave(preview, line?.key);
              }}
            />
            <span className={styles.unit}>{unit}</span>
          </span>
        </Field>
      ) : null}

      <Field label="Special instructions" optional>
        <Textarea value={note} maxLength={240} rows={2} onChange={(e) => setNote(e.target.value)} />
      </Field>

      <div className={styles.foot}>
        {line ? (
          <Button variant="danger" onClick={() => onRemove(line.key)}>
            Remove
          </Button>
        ) : null}
        {unit ? null : (
          <QuantityStepper
            value={quantity}
            onChange={setQuantity}
            min={1}
            max={MAX_LINE_QUANTITY}
            size="lg"
            label={`Quantity of ${item.name}`}
          />
        )}
        <Button variant="action" className={styles.add} disabled={!ready} onClick={() => onSave(preview, line?.key)}>
          <span>{label}</span>
          {ready ? (
            <span>
              {" · "}
              <Money cents={lineCents(preview)} />
            </span>
          ) : null}
        </Button>
      </div>
    </div>
  );
}
