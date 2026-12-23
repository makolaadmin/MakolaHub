"use client";

import { Children, useEffect, useId, useRef, useState } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { useHoldPageScroll } from "@makola/ui";
import type { CatalogueItem, ModifierGroup } from "@/lib/catalogue/catalogue";
import { formatCents } from "@/lib/catalogue/paths";
import { nowCents } from "@/lib/catalogue/pricing";
import { SHOP_WORDS, variantLabel } from "@/lib/catalogue/shop";
import { cartRequest } from "@/components/storefront/cart-client";
import styles from "./item-dialog.module.css";

interface Props {
  item: CatalogueItem | null;
  groups: ModifierGroup[];
  onClose: () => void;
  onAdded: (added: { quantity: number; cents: number; detail?: string }) => void;
}

const MAX_QUANTITY = 20;

/**
 * The dialog grows with what there is to choose (owner request, 2026-12-21): today's
 * size is the largest; a dish with one short choice is smaller, one with none smaller
 * still, in width and height alike.
 */
function dialogSize(item: CatalogueItem, groups: readonly ModifierGroup[]): "compact" | "medium" | "full" {
  const sizes = item.variants.filter((v) => v.soldBy === "unit").length > 1 ? 1 : 0;
  const sections = sizes + groups.length;
  const rows = groups.reduce((n, g) => n + g.options.length, 0) + (sizes ? item.variants.length : 0);
  if (sections === 0) return "compact";
  if (sections === 1 && rows <= 4) return "medium";
  return "full";
}

/**
 * The dish dialog (UI_UX §5.8). On the native <dialog> with showModal(), so the
 * page behind is inert: Escape, the close button or a backdrop press closes it,
 * and focus returns to the dish that opened it. Photo beside the details on wide
 * screens; a full-height sheet on phones. The footer (quantity and the Add button
 * with its total) never scrolls away. Keyed by dish, so each one starts fresh.
 */
export function ItemDialog({ item, groups, onClose, onAdded }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const closingFromProp = useRef(false);
  const pressOnBackdrop = useRef(false);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useHoldPageScroll(item !== null);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (item && !dialog.open) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!item && dialog.open) {
      closingFromProp.current = true;
      dialog.close();
    }
  }, [item]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onCancel = (event: Event) => {
      event.preventDefault();
      onCloseRef.current();
    };
    const onNativeClose = () => {
      const target = returnTo.current;
      returnTo.current = null;
      if (target?.isConnected) target.focus();
      if (!closingFromProp.current) onCloseRef.current();
      closingFromProp.current = false;
    };
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onNativeClose);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onNativeClose);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={styles.dialog}
      data-photo={item?.imageUrl || item?.variants.some((v) => v.imageUrl) ? "" : undefined}
      data-size={item ? dialogSize(item, groups) : undefined}
      onPointerDown={(event) => {
        pressOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressOnBackdrop.current && event.target === event.currentTarget) onClose();
        pressOnBackdrop.current = false;
      }}
    >
      {item ? (
        <ItemSheet
          key={item.offeringId}
          item={item}
          groups={groups}
          titleId={titleId}
          onClose={onClose}
          onAdded={onAdded}
        />
      ) : null}
    </dialog>
  );
}

function ItemSheet({
  item,
  groups,
  titleId,
  onClose,
  onAdded,
}: {
  item: CatalogueItem;
  groups: ModifierGroup[];
  titleId: string;
  onClose: () => void;
  onAdded: Props["onAdded"];
}) {
  const sellable = item.variants.filter((v) => v.soldBy === "unit");
  const [variantId, setVariantId] = useState(
    (sellable.find((v) => v.isDefault && v.isAvailable) ?? sellable.find((v) => v.isAvailable))?.variantId ?? "",
  );
  const [selected, setSelected] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      groups.map((g) => [
        g.id,
        g.options
          .filter((o) => o.isDefault)
          .slice(0, g.maxSelect)
          .map((o) => o.id),
      ]),
    ),
  );
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nudged, setNudged] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const sections = useRef<Record<string, HTMLFieldSetElement | null>>({});

  const variant = sellable.find((v) => v.variantId === variantId);
  // The chosen size's own photo, else the dish's (0034).
  const photo = variant?.imageUrl ?? item.imageUrl;
  const chosen = Object.values(selected).flat();
  const optionPrice = groups
    .flatMap((g) => g.options)
    .filter((o) => chosen.includes(o.id))
    .reduce((sum, o) => sum + o.priceDeltaCents, 0);
  const unitCents = (variant ? nowCents(variant) : 0) + optionPrice;
  const words = SHOP_WORDS[item.division];
  // Never more than what is left, when it runs low.
  const most = Math.min(MAX_QUANTITY, variant?.left ?? MAX_QUANTITY);
  const amount = Math.min(quantity, most);
  // With one pack there is no choice to show it: its name and what is left go under the title.
  const pack =
    sellable.length === 1
      ? [variantLabel(item, variantId), variant?.left ? `Only ${variant.left} left` : null].filter(Boolean).join(" · ")
      : "";
  const missing = groups.find((g) => (selected[g.id] ?? []).length < g.minSelect);

  const register = (id: string, node: HTMLFieldSetElement | null) => {
    sections.current[id] = node;
  };

  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Scrolls the sheet (never the page) to a section, and can mark it briefly. */
  const reveal = (id: string, mark: boolean) => {
    const section = sections.current[id];
    const area = scroller.current;
    if (!section || !area) return;
    area.scrollTo({ top: Math.max(0, section.offsetTop - 16), behavior: reduceMotion() ? "auto" : "smooth" });
    if (mark) {
      setNudged(id);
      window.setTimeout(() => setNudged((current) => (current === id ? null : current)), 900);
      section.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus({ preventScroll: true });
    }
  };

  const choose = (group: ModifierGroup, optionId: string) => {
    const now = selected[group.id] ?? [];
    let next: string[];
    if (group.maxSelect === 1) next = [optionId];
    else if (now.includes(optionId)) next = now.filter((id) => id !== optionId);
    else if (now.length < group.maxSelect) next = [...now, optionId];
    else return;
    const updated = { ...selected, [group.id]: next };
    setSelected(updated);
    // A single choice is complete: guide the eye to the next required choice.
    if (group.maxSelect === 1) {
      const after = groups.slice(groups.indexOf(group) + 1).find((g) => (updated[g.id] ?? []).length < g.minSelect);
      if (after) window.setTimeout(() => reveal(after.id, false), 180);
    }
  };

  const add = async () => {
    if (missing) {
      reveal(missing.id, true);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await cartRequest({
      action: "add",
      offeringId: item.offeringId,
      variantId,
      quantity: amount,
      modifierIds: chosen,
    });
    setBusy(false);
    if (result.ok) {
      const names = groups
        .flatMap((g) => g.options)
        .filter((o) => chosen.includes(o.id))
        .map((o) => o.name);
      const detail = [variantLabel(item, variantId), ...names].filter(Boolean).join(" · ");
      onAdded({ quantity: amount, cents: unitCents * amount, detail: detail || undefined });
    } else setError(result.message);
  };

  return (
    <div className={styles.sheet}>
      <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
        <X aria-hidden="true" />
      </button>

      {photo ? (
        <div className={styles.photo}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt={item.imageAlt} width={900} height={900} />
        </div>
      ) : null}

      <form
        className={styles.body}
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <div className={styles.scroll} ref={scroller}>
          {photo ? (
            <div className={styles.inlinePhoto}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt="" width={900} height={900} />
            </div>
          ) : null}

          <header className={styles.head}>
            <h2 id={titleId} className={styles.title}>
              {item.name}
            </h2>
            {item.description ? (
              <p className={styles.description} title={item.description}>
                {item.description}
              </p>
            ) : null}
            {variant && variant.offerCents > 0 ? (
              <p className={styles.offer}>
                {variant.offerLabel} · {formatCents(variant.offerCents)} off
              </p>
            ) : null}
            {pack ? <p className={styles.pack}>{pack}</p> : null}
          </header>

          {sellable.length === 0 ? (
            <p className={styles.notice}>
              {formatCents(item.fromPriceCents)} / {item.variants[0]?.unit}. Weighed at the counter, in store only.
            </p>
          ) : null}

          {sellable.length > 1 ? (
            <Section
              id="variant"
              register={register}
              legend={words.size}
              status={variant ? "done" : "required"}
              nudged={nudged === "variant"}
              layout="cards"
            >
              {sellable.map((v) => (
                <Choice
                  key={v.variantId}
                  layout="cards"
                  type="radio"
                  name="variant"
                  label={v.name}
                  aside={v.isAvailable ? formatCents(nowCents(v)) : "Sold out"}
                  note={v.isAvailable && v.left ? `Only ${v.left} left` : null}
                  checked={v.variantId === variantId}
                  disabled={!v.isAvailable}
                  onChange={() => {
                    setVariantId(v.variantId);
                    const first = groups.find((g) => (selected[g.id] ?? []).length < g.minSelect);
                    if (first) window.setTimeout(() => reveal(first.id, false), 180);
                  }}
                />
              ))}
            </Section>
          ) : null}

          {groups.map((group) => {
            const count = (selected[group.id] ?? []).length;
            const required = group.minSelect > 0;
            const full = group.maxSelect > 1 && count >= group.maxSelect;
            const hint =
              group.maxSelect === 1
                ? null
                : count > 0
                  ? `${count} of ${group.maxSelect}`
                  : required
                    ? `Choose ${group.minSelect} to ${group.maxSelect}`
                    : `Up to ${group.maxSelect}`;
            // A short single choice reads best as cards side by side; longer lists stay rows.
            const layout: Layout =
              group.maxSelect === 1 && group.options.length <= 4 && group.options.every((o) => o.name.length <= 18)
                ? "cards"
                : "list";
            return (
              <Section
                key={group.id}
                id={group.id}
                register={register}
                legend={group.name}
                hint={hint}
                status={required ? (count >= group.minSelect ? "done" : "required") : "optional"}
                nudged={nudged === group.id}
                layout={layout}
              >
                {group.options.map((o) => {
                  const checked = (selected[group.id] ?? []).includes(o.id);
                  return (
                    <Choice
                      key={o.id}
                      layout={layout}
                      type={group.maxSelect === 1 ? "radio" : "checkbox"}
                      name={group.id}
                      label={o.name}
                      aside={
                        !o.isAvailable
                          ? "Sold out"
                          : o.priceDeltaCents > 0
                            ? `+${formatCents(o.priceDeltaCents)}`
                            : null
                      }
                      checked={checked}
                      disabled={!o.isAvailable || (full && !checked)}
                      onChange={() => choose(group, o.id)}
                    />
                  );
                })}
              </Section>
            );
          })}
        </div>

        {sellable.length > 0 ? (
          <footer className={styles.foot}>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
            <div className={styles.footRow}>
              <div className={styles.stepper} role="group" aria-label={`Quantity of ${item.name}`}>
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={amount <= 1}
                  onClick={() => setQuantity(Math.max(1, amount - 1))}
                >
                  <Minus aria-hidden="true" />
                </button>
                <output aria-live="polite">{amount}</output>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={amount >= most}
                  onClick={() => setQuantity(Math.min(most, amount + 1))}
                >
                  <Plus aria-hidden="true" />
                </button>
              </div>
              <button
                type="submit"
                className={styles.add}
                data-missing={missing ? "" : undefined}
                aria-busy={busy || undefined}
                disabled={busy}
              >
                {missing ? (
                  <span>Choose {missing.name.toLowerCase()}</span>
                ) : (
                  <>
                    <span>{busy ? "Adding…" : words.add}</span>
                    <span className={styles.addTotal}>{formatCents(unitCents * amount)}</span>
                  </>
                )}
              </button>
            </div>
          </footer>
        ) : null}
      </form>
    </div>
  );
}

type Layout = "cards" | "list";

/* A choice group (owner request, 2026-12-21: clean, simple and powerful): the name, a
   quiet state on the right (Required until chosen, then a green tick; Optional), a
   count only where several may be chosen, then cards or rows. */
function Section({
  id,
  register,
  legend,
  hint,
  status,
  nudged,
  layout,
  children,
}: {
  id: string;
  register: (id: string, node: HTMLFieldSetElement | null) => void;
  legend: string;
  hint?: string | null;
  status: "required" | "done" | "optional";
  nudged: boolean;
  layout: Layout;
  children: React.ReactNode;
}) {
  return (
    <fieldset
      className={styles.section}
      data-nudged={nudged ? "" : undefined}
      ref={(node) => {
        register(id, node);
      }}
    >
      <legend className={styles.legend}>
        <span className={styles.legendName}>{legend}</span>
        <span className={styles.status} data-status={status}>
          {hint ? <span className={styles.legendHint}>{hint}</span> : null}
          {status === "done" ? (
            <>
              <Check aria-hidden="true" />
              <span className="sr-only">Done</span>
            </>
          ) : status === "required" ? (
            "Required"
          ) : hint ? null : (
            "Optional"
          )}
        </span>
      </legend>
      <div
        className={layout === "cards" ? styles.cards : styles.choices}
        data-count={layout === "cards" ? Math.min(Children.count(children), 4) : undefined}
      >
        {children}
      </div>
    </fieldset>
  );
}

function Choice({
  layout,
  type,
  name,
  label,
  aside,
  note,
  checked,
  disabled,
  onChange,
}: {
  layout: Layout;
  type: "radio" | "checkbox";
  name: string;
  label: string;
  aside: string | null;
  /** A second quiet line on a card: "Only 3 left". */
  note?: string | null;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  const input = <input type={type} name={name} checked={checked} disabled={disabled} onChange={onChange} />;
  if (layout === "cards") {
    return (
      <label className={styles.card}>
        {input}
        <span className={styles.cardName}>{label}</span>
        {aside ? <span className={styles.cardAside}>{aside}</span> : null}
        {note ? <span className={styles.cardNote}>{note}</span> : null}
      </label>
    );
  }
  return (
    <label className={styles.choice} data-type={type}>
      {input}
      <span className={styles.choiceLabel}>{label}</span>
      {aside ? <span className={styles.choiceAside}>{aside}</span> : null}
      <span className={styles.mark} aria-hidden="true">
        <Check />
      </span>
    </label>
  );
}
