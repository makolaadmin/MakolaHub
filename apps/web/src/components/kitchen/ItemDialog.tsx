"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Minus, Plus, X } from "lucide-react";
import { flushSync } from "react-dom";
import { Reveal, useHoldPageScroll } from "@makola/ui";
import type { CatalogueItem, ModifierGroup } from "@/lib/catalogue/catalogue";
import { formatCents } from "@/lib/catalogue/paths";
import { nowCents } from "@/lib/catalogue/pricing";
import { sizeWithPieces } from "@/lib/catalogue/pieces";
import { SHOP_WORDS, variantLabel } from "@/lib/catalogue/shop";
import { cartRequest } from "@/components/storefront/cart-client";
import { QuantityInput } from "@/components/storefront/QuantityInput";
import styles from "./item-dialog.module.css";

interface Props {
  item: CatalogueItem | null;
  groups: ModifierGroup[];
  /** Goes well with (K3): other one-tap dishes, shown when this one has nothing to choose. */
  pairs?: readonly CatalogueItem[];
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
export function ItemDialog({ item, groups, pairs = [], onClose, onAdded }: Props) {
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
          pairs={pairs}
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
  pairs,
  titleId,
  onClose,
  onAdded,
}: {
  item: CatalogueItem;
  groups: ModifierGroup[];
  pairs: readonly CatalogueItem[];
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
  /** The Goes well with dishes ticked, by offering. */
  const [ticked, setTicked] = useState<readonly string[]>([]);
  /** The dish itself is in the order, when a ticked dish could not follow it: a retry adds only those. */
  const [mainAdded, setMainAdded] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const sections = useRef<Record<string, HTMLElement | null>>({});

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
  // Only with nothing to choose (and something to sell): a dish with choices has no empty room.
  const pairing = sellable.length === 1 && groups.length === 0 ? pairs : [];
  const pairCents = (pair: CatalogueItem) => nowCents(pair.variants[0]!);
  const tickedPairs = pairing.filter((p) => ticked.includes(p.offeringId));
  const total = (mainAdded ? 0 : unitCents * amount) + tickedPairs.reduce((sum, p) => sum + pairCents(p), 0);

  // One group is open at a time (owner choice "C", 2026-12-23): the first that still needs a choice.
  const ids = [...(sellable.length > 1 ? ["variant"] : []), ...groups.map((g) => g.id)];
  const [open, setOpen] = useState<string | null>(() => missing?.id ?? ids[0] ?? null);
  const folds = ids.length > 1;

  const register = (id: string, node: HTMLElement | null) => {
    sections.current[id] = node;
  };

  const following = useRef(0);
  useEffect(() => () => cancelAnimationFrame(following.current), []);

  /** Keeps a group in sight while it unfolds: the sheet (never the page) glides along with it. */
  const follow = (id: string) => {
    cancelAnimationFrame(following.current);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let begun = 0;
    let last = 0;
    const step = (now: number) => {
      const section = sections.current[id];
      const area = scroller.current;
      if (!section || !area) return;
      const top = section.offsetTop;
      const end = top + section.offsetHeight;
      const from = area.scrollTop;
      let to = from;
      if (top < from) to = top;
      else if (end > from + area.clientHeight) to = Math.min(top, end - area.clientHeight);
      // The clock starts with the first frame.
      if (!begun) begun = last = now;
      // The same share of what is left in the same time, however fast the screen is.
      const share = still ? 1 : 1 - Math.exp(-Math.max(0, now - last) / 70);
      last = now;
      if (to !== from) area.scrollTop = Math.abs(to - from) < 1 ? to : from + (to - from) * share;
      if (now - begun < 700) following.current = requestAnimationFrame(step);
    };
    following.current = requestAnimationFrame(step);
  };

  const reveal = (id: string, mark: boolean) => {
    // Its choices must be there before they can be focused.
    flushSync(() => setOpen(id));
    follow(id);
    if (mark) {
      setNudged(id);
      window.setTimeout(() => setNudged((current) => (current === id ? null : current)), 900);
      sections.current[id]?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus({ preventScroll: true });
    }
  };

  const toggle = (id: string) => (open === id ? setOpen(null) : reveal(id, false));

  const choose = (group: ModifierGroup, optionId: string) => {
    const now = selected[group.id] ?? [];
    let next: string[];
    // A second press takes an answer back, except the one answer a group must have.
    if (now.includes(optionId) && !oneNeeded(group)) next = now.filter((id) => id !== optionId);
    else if (group.maxSelect === 1) next = [optionId];
    else if (now.length < group.maxSelect) next = [...now, optionId];
    else return;
    const updated = { ...selected, [group.id]: next };
    setSelected(updated);
    // A single choice is complete: guide the eye to the next required choice.
    if (group.maxSelect === 1 && next.length > 0) {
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
    if (!mainAdded) {
      const result = await cartRequest({
        action: "add",
        offeringId: item.offeringId,
        variantId,
        quantity: amount,
        modifierIds: chosen,
      });
      if (!result.ok) {
        setBusy(false);
        setError(result.message);
        return;
      }
    }
    // The ticked dishes follow, one each; the cart queues the requests in order.
    const added: CatalogueItem[] = [];
    const failed: { pair: CatalogueItem; message: string }[] = [];
    for (const pair of tickedPairs) {
      const result = await cartRequest({
        action: "add",
        offeringId: pair.offeringId,
        variantId: pair.variants[0]!.variantId,
        quantity: 1,
        modifierIds: [],
      });
      if (result.ok) added.push(pair);
      else failed.push({ pair, message: result.message });
    }
    setBusy(false);
    if (failed.length > 0) {
      setMainAdded(true);
      setTicked(failed.map((f) => f.pair.offeringId));
      setError(
        `${item.name} is in your order. ${failed.map((f) => f.pair.name).join(", ")} could not be added: ${failed[0]!.message}`,
      );
      return;
    }
    const names = groups
      .flatMap((g) => g.options)
      .filter((o) => chosen.includes(o.id))
      .map((o) => o.name);
    const detail = [
      variantLabel(item, variantId),
      ...names,
      added.length > 0 ? `With ${added.map((p) => p.name).join(", ")}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    onAdded({
      quantity: amount,
      cents: (mainAdded ? 0 : unitCents * amount) + added.reduce((sum, p) => sum + pairCents(p), 0),
      detail: detail || undefined,
    });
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
              chosen={
                variant
                  ? `${sizeWithPieces(variant.name, variant.pieces)} ${formatCents(nowCents(variant))}`
                  : "Sold out"
              }
              open={!folds || open === "variant"}
              onToggle={folds ? () => toggle("variant") : null}
              required
              nudged={nudged === "variant"}
            >
              {sellable.map((v) => (
                <Choice
                  key={v.variantId}
                  type="radio"
                  name="variant"
                  label={sizeWithPieces(v.name, v.pieces)}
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

          {pairing.length > 0 ? (
            <section className={styles.pairs} aria-labelledby={`${titleId}-pairs`}>
              <h3 id={`${titleId}-pairs`} className={styles.pairsTitle}>
                Goes well with <span>added with this dish</span>
              </h3>
              <ul className={styles.pairList}>
                {pairing.map((pair) => {
                  const on = ticked.includes(pair.offeringId);
                  return (
                    <li key={pair.offeringId}>
                      <button
                        type="button"
                        className={styles.pair}
                        aria-pressed={on}
                        onClick={() =>
                          setTicked(on ? ticked.filter((id) => id !== pair.offeringId) : [...ticked, pair.offeringId])
                        }
                      >
                        <span className={styles.pairPhoto} aria-hidden="true">
                          {pair.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={pair.imageUrl} alt="" width={92} height={92} loading="lazy" />
                          ) : (
                            pair.name.charAt(0)
                          )}
                        </span>
                        <span className={styles.pairName}>
                          {pair.name}
                          <small>{formatCents(pairCents(pair))}</small>
                        </span>
                        <span className={styles.pairMark} aria-hidden="true">
                          {on ? <Check /> : <Plus />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {groups.map((group) => {
            const picked = group.options.filter((o) => (selected[group.id] ?? []).includes(o.id));
            const count = picked.length;
            const extra = picked.reduce((sum, o) => sum + o.priceDeltaCents, 0);
            const required = group.minSelect > 0;
            const full = group.maxSelect > 1 && count >= group.maxSelect;
            const chosenText =
              count > 0
                ? [picked.map((o) => o.name).join(", "), extra > 0 ? `+${formatCents(extra)}` : null]
                    .filter(Boolean)
                    .join(" ")
                : group.maxSelect > 1
                  ? required
                    ? `Choose ${group.minSelect} to ${group.maxSelect}`
                    : `Up to ${group.maxSelect}`
                  : required
                    ? "Choose one"
                    : "None";
            return (
              <Section
                key={group.id}
                id={group.id}
                register={register}
                legend={group.name}
                chosen={chosenText}
                required={required}
                checkboxes={!oneNeeded(group)}
                several={group.maxSelect > 1}
                open={!folds || open === group.id}
                onToggle={folds ? () => toggle(group.id) : null}
                nudged={nudged === group.id}
              >
                {group.options.map((o) => {
                  const checked = (selected[group.id] ?? []).includes(o.id);
                  return (
                    <Choice
                      key={o.id}
                      type={oneNeeded(group) ? "radio" : "checkbox"}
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
                  disabled={mainAdded || amount <= 1}
                  onClick={() => {
                    setQuantity(Math.max(1, amount - 1));
                    setError(null);
                  }}
                >
                  <Minus aria-hidden="true" />
                </button>
                {/* Typed in up to the most (20, or what is left); more says why. */}
                <QuantityInput
                  value={amount}
                  min={1}
                  max={most}
                  label={`Quantity of ${item.name}`}
                  disabled={mainAdded}
                  className={styles.count}
                  announce={String(amount)}
                  onCommit={(next, capped) => {
                    setQuantity(next);
                    setError(
                      capped
                        ? most < MAX_QUANTITY
                          ? `Only ${most} left.`
                          : `You can add up to ${MAX_QUANTITY} at a time.`
                        : null,
                    );
                  }}
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={mainAdded || amount >= most}
                  onClick={() => {
                    setQuantity(Math.min(most, amount + 1));
                    setError(null);
                  }}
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
                    <span className={styles.addTotal}>{formatCents(total)}</span>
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

/** A group that must have exactly one answer: radios. Any other can be emptied: checkboxes, as on the till. */
const oneNeeded = (group: ModifierGroup) => group.minSelect > 0 && group.maxSelect === 1;

/* A choice group (owner choice "C", 2026-12-23): one line with its name, a red asterisk when a
   choice is needed, and what is chosen; pressing it opens its choices and folds the others. A
   dish with a single group has nothing to fold. */
function Section({
  id,
  register,
  legend,
  chosen,
  required,
  several = false,
  checkboxes = false,
  nudged,
  open,
  onToggle,
  children,
}: {
  id: string;
  register: (id: string, node: HTMLElement | null) => void;
  legend: string;
  /** What is chosen, or what to do when nothing is. */
  chosen: string;
  required: boolean;
  /** Several may be chosen. */
  several?: boolean;
  /** Its choices can be taken off again: checkboxes, not radios. */
  checkboxes?: boolean;
  nudged: boolean;
  open: boolean;
  /** Null when it is the only group, which stays open. */
  onToggle: (() => void) | null;
  children: React.ReactNode;
}) {
  const nameId = useId();
  const choicesId = useId();
  const name = (
    <span id={nameId} className={styles.legendName}>
      {legend}
      {required ? (
        <>
          <span className={styles.asterisk} aria-hidden="true">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </>
      ) : null}
    </span>
  );
  return (
    <section
      className={styles.section}
      data-nudged={nudged ? "" : undefined}
      ref={(node) => {
        register(id, node);
      }}
    >
      {onToggle ? (
        <button
          type="button"
          className={styles.legend}
          aria-expanded={open}
          aria-controls={choicesId}
          onClick={onToggle}
        >
          {name}
          <span className={styles.chosen}>{chosen}</span>
          <ChevronDown aria-hidden="true" />
        </button>
      ) : (
        <div className={styles.legend}>
          {name}
          {several ? <span className={styles.chosen}>{chosen}</span> : null}
        </div>
      )}
      <Reveal open={open}>
        <div
          id={choicesId}
          role={checkboxes ? "group" : "radiogroup"}
          aria-labelledby={nameId}
          className={styles.choices}
        >
          {children}
        </div>
      </Reveal>
    </section>
  );
}

function Choice({
  type,
  name,
  label,
  aside,
  note,
  checked,
  disabled,
  onChange,
}: {
  type: "radio" | "checkbox";
  name: string;
  label: string;
  aside: string | null;
  /** What is left, when it runs low: "Only 3 left". */
  note?: string | null;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <label className={styles.choice}>
      <input type={type} name={name} checked={checked} disabled={disabled} onChange={onChange} />
      <span className={styles.choiceLabel}>{label}</span>
      {note ? <span className={styles.choiceNote}>{note}</span> : null}
      {aside ? <span className={styles.choiceAside}>{aside}</span> : null}
    </label>
  );
}
