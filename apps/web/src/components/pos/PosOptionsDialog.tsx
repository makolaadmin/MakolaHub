"use client";

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { Trash2 } from "lucide-react";
import { Button, Dialog, Field, Input, Money, QuantityStepper } from "@makola/ui";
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
import { sizeWithPieces } from "@/lib/catalogue/pieces";
import type { PosModifierGroup } from "@/lib/pos/types";
import { variantSellable } from "./catalogue";
import type { PosTileItem } from "./PosMenuGrid";
import styles from "./options.module.css";

interface Props {
  /** What the item goes into, as the button says it: Checkout rings up a sale. */
  readonly into: "Order" | "Sale";
  /** The item being added, or the line being edited (with its item). */
  readonly target: { readonly item: PosTileItem; readonly line?: PosCartLine } | null;
  readonly onClose: () => void;
  readonly onSave: (line: PosCartLine, replacing?: string) => void;
  readonly onRemove: (key: string) => void;
}

/** A choice as the window draws it. */
interface Choice {
  readonly id: string;
  readonly name: string;
  /** Shown beside or under the name; null when it does not change the price. */
  readonly price: string | null;
  readonly checked: boolean;
  readonly disabled?: boolean;
}

/** "+$1.50", or "−$1.00" for an option that lowers the price. */
function priceChange(cents: number): string | null {
  if (cents === 0) return null;
  return `${cents > 0 ? "+" : "−"}${formatCents(Math.abs(cents))}`;
}

/** Up to four short names share one row; anything longer goes two by two. */
function columnsFor(choices: readonly Choice[]): number {
  const longest = Math.max(...choices.map((c) => c.name.length));
  if (choices.length === 3 && longest <= 14) return 3;
  if (choices.length === 4 && longest <= 9) return 4;
  return 2;
}

/** What is still to choose, or the count where several may be chosen; nothing once it is done. */
function groupState(group: PosModifierGroup, chosen: number): { text: string | null; missing: boolean } {
  const { min_select: min, max_select: max } = group;
  if (chosen < min) return { text: min === max ? `Choose ${min}` : `Choose ${min} to ${max}`, missing: true };
  if (max > 1) return { text: chosen ? `${chosen} of ${max}` : `Up to ${max}`, missing: false };
  return { text: min ? null : "Optional", missing: false };
}

/**
 * The item options window (UI_UX §3.4; redesigned at the owner's request, 2026-12-23): size,
 * options, a note, and quantity (or the weight, for items sold by weight: ADR-088), then
 * "Add to Order · $12.50" ("Add to Sale" at Checkout). The price shown is the catalogue's; the order's total always comes
 * from the server.
 */
export function PosOptionsDialog({ into, target, onClose, onSave, onRemove }: Props) {
  const weightRef = useRef<HTMLInputElement>(null);
  const item = target?.item;
  const plain = item !== undefined && item.variants.length === 1 && item.modifier_groups.length === 0;
  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={
        item ? (
          <>
            {item.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.image_url} alt="" width={48} height={48} className={styles.photo} />
            ) : null}
            {item.name}
          </>
        ) : (
          ""
        )
      }
      initialFocus={weightRef}
      className={plain ? `${styles.dialog} ${styles.small}` : styles.dialog}
    >
      {target ? (
        <Body
          key={target.line?.key ?? target.item.offering_id}
          {...target}
          into={into}
          weightRef={weightRef}
          onSave={onSave}
          onRemove={onRemove}
        />
      ) : null}
    </Dialog>
  );
}

/** One question: its name, its state, and the answers as even buttons. */
function Choices({
  legend,
  state,
  type,
  choices,
  onChoose,
  sectionRef,
}: {
  legend: string;
  state: { text: string | null; missing: boolean };
  type: "radio" | "checkbox";
  choices: readonly Choice[];
  onChoose: (id: string) => void;
  sectionRef?: (node: HTMLFieldSetElement | null) => void;
}) {
  const name = useId();
  const columns = columnsFor(choices);
  return (
    <fieldset className={styles.group} ref={sectionRef}>
      <legend className={styles.legend}>
        {legend}
        {state.text ? (
          <span className={styles.state} data-missing={state.missing ? "" : undefined}>
            {state.text}
          </span>
        ) : null}
      </legend>
      <div
        className={styles.choices}
        style={{ "--columns": columns } as CSSProperties}
        data-count={choices.length}
        data-stacked={columns > 2 ? "" : undefined}
      >
        {choices.map((choice) => (
          <label key={choice.id} className={styles.choice}>
            <input
              type={type}
              name={name}
              checked={choice.checked}
              disabled={choice.disabled}
              onChange={() => onChoose(choice.id)}
            />
            <span className={styles.name}>{choice.name}</span>
            {choice.price ? <span className={styles.price}>{choice.price}</span> : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Body({
  into,
  item,
  line,
  weightRef,
  onSave,
  onRemove,
}: {
  /** The weight box takes the focus: with one price and no options, typing it is all there is to do. */
  weightRef: RefObject<HTMLInputElement | null>;
  item: PosTileItem;
  line?: PosCartLine;
  into: Props["into"];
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
      // A second tap takes an answer back, except the one answer a group must have.
      if (current.includes(optionId) && !(group.min_select > 0 && group.max_select === 1))
        return current.filter((id) => id !== optionId);
      if (group.max_select === 1) return [...current.filter((id) => !inGroup.includes(id)), optionId];
      if (current.filter((id) => inGroup.includes(id)).length >= group.max_select) return current;
      return [...current, optionId];
    });
  };

  const ready = variantOk && !missing && (!unit || (weight !== null && !tooHeavy));
  const label = !variantOk
    ? "Sold out"
    : missing
      ? `Choose ${missing.name.toLowerCase()}`
      : unit && !weight
        ? "Enter the weight"
        : line
          ? `Update ${into}`
          : `Add to ${into}`;

  const sections = useRef(new Map<string, HTMLFieldSetElement>());
  const save = () => {
    if (ready) return onSave(preview, line?.key);
    // Something is not chosen yet: show where.
    const section = missing && sections.current.get(missing.id);
    section?.scrollIntoView({ block: "nearest" });
    section?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus({ preventScroll: true });
  };
  const saveOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    // Focus goes back to the card on save: the same key press must not open it again.
    event.preventDefault();
    if (ready) save();
  };

  return (
    <div className={styles.window}>
      <div className={styles.scroll}>
        {item.variants.length > 1 ? (
          <Choices
            legend={item.division_code === "store" ? "Pack" : "Size"}
            state={{ text: variantOk || !sellable.length ? null : "Choose 1", missing: !variantOk }}
            type="radio"
            choices={item.variants.map((v) => ({
              id: v.variant_id,
              name: sizeWithPieces(v.name, v.pieces),
              price: variantSellable(v)
                ? `${formatCents(variantNowCents(v))}${weighedIn(v) ? ` / ${weighedIn(v)}` : ""}`
                : "Sold out",
              checked: variantId === v.variant_id,
              disabled: !variantSellable(v),
            }))}
            onChoose={setVariantId}
          />
        ) : null}

        {item.modifier_groups.map((group) => {
          const count = group.options.filter((o) => chosen.includes(o.id)).length;
          const full = group.max_select > 1 && count >= group.max_select;
          return (
            <Choices
              key={group.id}
              legend={group.name}
              state={groupState(group, count)}
              type={group.min_select > 0 && group.max_select === 1 ? "radio" : "checkbox"}
              choices={group.options.map((o) => ({
                id: o.id,
                name: o.name,
                price: priceChange(o.price_delta_cents),
                checked: chosen.includes(o.id),
                disabled: full && !chosen.includes(o.id),
              }))}
              onChoose={(id) => toggle(group, id)}
              sectionRef={(node) => {
                if (node) sections.current.set(group.id, node);
                else sections.current.delete(group.id);
              }}
            />
          );
        })}

        {unit ? (
          <Field
            label={`Weight · ${formatCents(preview.unitCents)} / ${unit}`}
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
                onKeyDown={saveOnEnter}
              />
              <span className={styles.unit}>{unit}</span>
            </span>
          </Field>
        ) : null}

        <Input
          aria-label="Special instructions"
          placeholder="Special instructions"
          autoComplete="off"
          maxLength={240}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={saveOnEnter}
        />
      </div>

      <div className={styles.foot}>
        {line ? (
          <Button
            variant="danger"
            className={styles.remove}
            aria-label={`Remove ${item.name}`}
            onClick={() => onRemove(line.key)}
          >
            <Trash2 aria-hidden="true" size={20} />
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
        {/* While a choice is missing it is a plain button that leads there, never a dead one. */}
        <Button
          variant={ready ? "action" : "default"}
          className={styles.add}
          disabled={!ready && !(variantOk && missing)}
          onClick={save}
        >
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
