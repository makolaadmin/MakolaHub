"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronsUpDown, Plus, ReceiptText, ScanBarcode, X } from "lucide-react";
import { IconButton, Menu, Money, type MenuEntry } from "@makola/ui";
import { PosLogo } from "@makola/ui/pos";
import { listOrders, recordPayment, type PosFailure } from "@/lib/pos/actions";
import { formatWeight, itemCount, lineFor, type OrderDetails, type PosCartLine } from "@/lib/pos/cart";
import { findBarcode, isBarcode, onlyWeighed } from "@/lib/pos/checkout";
import { activeSale, isEmpty, MAX_SALES, type Sales } from "@/lib/pos/sales";
import type { PosAddon, PosCategory, PosOrder, PosRegisterInfo } from "@/lib/pos/types";
import { addsDirectly, menuItems, soldOut, topCategories, variantSellable } from "./catalogue";
import { ChangeScreen, type PaidSale } from "./ChangeScreen";
import { CheckoutSale, type Entry } from "./CheckoutSale";
import { PayPad, type PadMessage } from "./PayPad";
import { PosMenuGrid, type PosTileItem } from "./PosMenuGrid";
import { PosOrders, type OrdersView } from "./PosOrders";
import { SideSwitch } from "./SideSwitch";
import type { Side } from "./till-side";
import { useLive, type LiveSource } from "./useLive";
import styles from "./checkout.module.css";

export type { PaidSale } from "./ChangeScreen";

interface Props {
  readonly info: PosRegisterInfo;
  readonly items: readonly PosTileItem[];
  readonly categories: readonly PosCategory[];
  readonly live: LiveSource;
  readonly sales: Sales;
  readonly paid: PaidSale | null;
  readonly offline: boolean;
  readonly locked: boolean;
  readonly notice: string | null;
  readonly account: readonly MenuEntry[];
  readonly orders: { readonly view: OrdersView; readonly focus: string | null; readonly opened: number } | null;
  /** True while a payment is on its way: the sale must not change. */
  readonly sending: RefObject<boolean>;
  readonly slots: readonly string[] | null;
  readonly openNow: boolean;
  readonly unavailable: (line: PosCartLine) => string | undefined;
  readonly onNotice: (text: string | null) => void;
  readonly onOrders: (view: OrdersView | null, focus?: string | null) => void;
  readonly onSide: (side: Side) => void;
  readonly onAdd: (line: PosCartLine) => void;
  readonly onQuantity: (key: string, quantity: number) => void;
  readonly onOptions: (item: PosTileItem, line?: PosCartLine) => void;
  readonly onDetails: (next: Partial<OrderDetails>) => void;
  readonly onNewKey: () => void;
  readonly onSending: (sending: boolean) => void;
  readonly onPaid: (paid: PaidSale) => void;
  readonly onNext: () => void;
  readonly onNewSale: () => void;
  readonly onOpenSale: (id: string) => void;
  readonly onClear: () => void;
  readonly onAddItems: (addon: PosAddon) => void;
  readonly onStopAddon: () => void;
  readonly onFailure: (failure: PosFailure) => void;
}

/**
 * The till's Checkout side (ADR-096, design D): scan, type the cash, done. The scan box is always
 * ready: a scanner types into the page like a keyboard, so any key outside a field goes to it. The
 * sale is the same one the Order side shows, and other sales wait in the tabs.
 */
export function PosCheckout({
  info,
  items,
  categories,
  live,
  sales,
  paid,
  offline,
  locked,
  notice,
  account,
  orders,
  sending,
  slots,
  openNow,
  unavailable,
  onNotice,
  onOrders,
  onSide,
  onAdd,
  onQuantity,
  onOptions,
  onDetails,
  onNewKey,
  onSending,
  onPaid,
  onNext,
  onNewSale,
  onOpenSale,
  onClear,
  onAddItems,
  onStopAddon,
  onFailure,
}: Props) {
  const sale = activeSale(sales);
  const scanRef = useRef<HTMLInputElement>(null);
  const ordersButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState(false);
  const [category, setCategory] = useState("all");
  const [entry, setEntry] = useState<Entry | null>(null);
  /** An earlier order being paid for now, in place of the sale. */
  const [collect, setCollect] = useState<PosOrder | null>(null);

  // ── The scan box is always ready ──────────────────────────────────────────
  useEffect(() => {
    // Not on a touch screen, where it would open the on-screen keyboard.
    if (window.matchMedia("(pointer: fine)").matches) scanRef.current?.focus();
  }, []);
  useEffect(() => {
    if (locked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
      const at = event.target;
      if (at instanceof HTMLElement && at.closest("input, textarea, select, [contenteditable], [role='menu']")) return;
      if (document.querySelector("dialog[open]")) return;
      // The key itself then lands in the box.
      scanRef.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [locked]);

  // ── Unpaid orders, counted on the Orders button ───────────────────────────
  const [unpaid, setUnpaid] = useState(0);
  const locationId = info.location?.id ?? "";
  const count = () =>
    void listOrders({ locationId, scope: info.can_view_all ? "all" : "mine", unpaid: true, q: "" })
      .then((result) => {
        if (result.ok) setUnpaid(result.orders.length);
      })
      // The number is a help only; Orders says what went wrong.
      .catch(() => undefined);
  const onCount = useEffectEvent(count);
  useEffect(() => {
    if (!locked) onCount();
  }, [locked, paid]);
  useLive(live, count, !locked, 60_000);

  // ── Adding ────────────────────────────────────────────────────────────────
  // A code on its way into the box is not a search for "0", "01", "012"…
  const term = /^\d+$/.test(search.trim()) ? "" : search.trim();
  const shown = menuItems(items, categories, {
    division: "all",
    category: term ? "all" : category,
    search: term,
  });

  /** Back to the sale, whatever is open. */
  const toSale = () => {
    setMenu(false);
    setSearch("");
    setCollect(null);
    if (orders) onOrders(null);
  };

  const busy = () => {
    if (!sending.current) return false;
    onNotice("The payment is being saved. Scan it again after.");
    return true;
  };

  function choose(item: PosTileItem) {
    if (soldOut(item) || busy()) return;
    toSale();
    onNotice(null);
    if (addsDirectly(item)) {
      const variant = item.variants.find(variantSellable)!;
      onAdd(lineFor({ item, variantId: variant.variant_id, modifierIds: [], note: null, quantity: 1 }));
      setEntry(null);
    } else if (onlyWeighed(item)) {
      onNext();
      setEntry({ kind: "new", item });
    } else {
      setEntry(null);
      onOptions(item);
    }
  }

  function scan() {
    const text = search.trim();
    if (!text) return;
    setSearch("");
    if (busy()) return;
    if (!isBarcode(text)) {
      const first = menuItems(items, categories, { division: "all", category: "all", search: text }).find(
        (i) => !soldOut(i),
      );
      if (first) choose(first);
      else onNotice(`Nothing matches “${text}”.`);
      return;
    }
    const found = findBarcode(items, text);
    if (!found) {
      onNotice(`No item has the barcode ${text}.`);
      return;
    }
    const { item, variant } = found;
    if (!variantSellable(variant)) {
      onNotice(`${item.name} is sold out.`);
    } else if (item.modifier_groups.length || variant.sold_by !== "unit") {
      choose(item);
    } else {
      toSale();
      onNotice(null);
      setEntry(null);
      onAdd(lineFor({ item, variantId: variant.variant_id, modifierIds: [], note: null, quantity: 1 }));
    }
  }

  const browsing = !orders && (menu || term !== "");
  const showsPaid = paid !== null && !browsing && !orders && !collect && !entry;

  const tabs = (
    <div className={styles.tabs} role="group" aria-label="Sales">
      {sales.list.map((s) => {
        const active = s.id === sale.id;
        const number = itemCount(s.lines);
        return (
          <span key={s.id} className={styles.tab} data-active={active ? "" : undefined}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (active || busy()) return;
                setEntry(null);
                onOpenSale(s.id);
              }}
            >
              Sale {s.number}
              <small>
                {!active
                  ? s.details.name.trim() || "On hold"
                  : showsPaid && paid.fromSale
                    ? "Paid"
                    : number
                      ? `${number} ${number === 1 ? "item" : "items"}`
                      : "New"}
              </small>
            </button>
            {active && s.lines.length && !showsPaid ? (
              <IconButton label={`Clear sale ${s.number}`} icon={<X />} onClick={onClear} />
            ) : null}
          </span>
        );
      })}
      {sales.list.length < MAX_SALES ? (
        <IconButton
          label="Hold this sale and start another"
          icon={<Plus />}
          disabled={isEmpty(sale)}
          onClick={() => {
            if (busy()) return;
            setEntry(null);
            onNewSale();
          }}
        />
      ) : null}
    </div>
  );

  let body: ReactNode;
  if (collect && !browsing) {
    body = (
      <CollectOrder
        key={collect.id}
        order={collect}
        offline={offline}
        notice={notice}
        onSending={onSending}
        onClose={() => {
          setCollect(null);
          onOrders("unpaid", collect.id);
        }}
        onPaid={(order) => {
          setCollect(null);
          onPaid({ order, fromSale: false });
        }}
        onFailure={onFailure}
      />
    );
  } else if (showsPaid) {
    body = (
      <ChangeScreen
        info={info}
        items={items}
        paid={paid}
        tabs={tabs}
        onView={() => onOrders("mine", paid.order.id)}
        onNext={() => {
          onNext();
          scanRef.current?.focus();
        }}
      />
    );
  } else {
    // The sale stays mounted under Orders and the menu, so its cash and its total are kept.
    body = (
      <CheckoutSale
        key={sale.id}
        info={info}
        items={items}
        categories={categories}
        sale={sale}
        tabs={tabs}
        entry={entry}
        offline={offline}
        locked={locked}
        notice={notice}
        slots={slots}
        openNow={openNow}
        unavailable={unavailable}
        onEntry={(next) => {
          if (!sending.current) setEntry(next);
        }}
        onAdd={onAdd}
        onChoose={choose}
        onQuantity={(key, quantity) => {
          onNotice(null);
          if (entry?.kind === "line" && entry.key === key) setEntry(null);
          onQuantity(key, quantity);
        }}
        onOptions={onOptions}
        onMenu={() => {
          setCategory("all");
          setMenu(true);
        }}
        onDetails={onDetails}
        onNewKey={onNewKey}
        onSending={onSending}
        onPaid={(order) => onPaid({ order, fromSale: true })}
        onStopAddon={onStopAddon}
        onFailure={onFailure}
      />
    );
  }

  return (
    <div className={styles.frame}>
      <header className={styles.top}>
        <PosLogo />
        <SideSwitch side="checkout" onChange={onSide} />
        <form
          role="search"
          className={styles.scan}
          onSubmit={(event) => {
            event.preventDefault();
            scan();
          }}
        >
          <ScanBarcode aria-hidden="true" />
          <input
            ref={scanRef}
            aria-label="Scan or search an item"
            placeholder="Scan or search an item"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSearch("");
            }}
          />
          {search ? <IconButton label="Clear search" icon={<X />} onClick={() => setSearch("")} /> : null}
        </form>
        <button
          ref={ordersButton}
          type="button"
          className={styles.ordersButton}
          aria-label={unpaid ? `Orders, ${unpaid} unpaid` : "Orders"}
          aria-pressed={orders !== null}
          onClick={() => {
            setMenu(false);
            setSearch("");
            setCollect(null);
            onOrders(orders ? null : "unpaid");
          }}
        >
          <ReceiptText aria-hidden="true" />
          <span>Orders</span>
          <b data-none={unpaid ? undefined : ""}>{unpaid}</b>
        </button>
        <Menu
          className={styles.who}
          label={`Account of ${info.staff.name}`}
          trigger={
            <>
              <span>
                <strong>{info.staff.name}</strong>
                <small data-offline={offline ? "" : undefined}>{offline ? "Offline" : "Online"}</small>
              </span>
              <ChevronsUpDown aria-hidden="true" />
            </>
          }
          items={[...account]}
        />
      </header>

      <main className={styles.main} data-over={orders || browsing ? "" : undefined}>
        {orders ? (
          <div className={styles.over}>
            <PosOrders
              key={orders.opened}
              info={info}
              live={live}
              view={orders.view}
              focusId={orders.focus}
              onView={(view) => onOrders(view)}
              onClose={() => {
                onOrders(null);
                ordersButton.current?.focus();
              }}
              onFailure={onFailure}
              onAddItems={onAddItems}
              onCollect={(order) => {
                onNotice(null);
                onNext();
                onOrders(null);
                setCollect(order);
              }}
            />
          </div>
        ) : browsing ? (
          <section className={styles.over} aria-label={term ? `Results for “${term}”` : "All items"}>
            <div className={styles.browse}>
              <div className={styles.categories} role="group" aria-label="Categories">
                {term ? (
                  <p>{shown.length ? `Results for “${term}”` : `Nothing matches “${term}”.`}</p>
                ) : (
                  [{ id: "all", name: "All" }, ...topCategories(categories, 12)].map((c) => (
                    <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
                      {c.name}
                    </button>
                  ))
                )}
              </div>
              <IconButton
                label="Back to the sale"
                icon={<X />}
                onClick={() => {
                  setMenu(false);
                  setSearch("");
                }}
              />
            </div>
            <div className={styles.grid}>
              <PosMenuGrid items={shown} categories={categories} onTap={choose} />
            </div>
          </section>
        ) : null}
        {body}
      </main>
    </div>
  );
}

/** An earlier order, found in Orders, paid for with the same keypad. */
function CollectOrder({
  order,
  offline,
  notice,
  onSending,
  onClose,
  onPaid,
  onFailure,
}: {
  order: PosOrder;
  offline: boolean;
  notice: string | null;
  onSending: (sending: boolean) => void;
  onClose: () => void;
  onPaid: (order: PosOrder) => void;
  onFailure: (failure: PosFailure) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What is still owed now (ADR-090): the database takes exactly this amount.
  const due = order.due_cents;
  const whole = due === order.total_cents;
  const text = offline ? "No connection. Use the paper fallback until it is back." : (error ?? notice);
  const message: PadMessage | null = text ? { tone: "bad", text } : null;
  return (
    <>
      <section className={styles.sale} aria-label={`Order ${order.number}`}>
        <div className={styles.head}>
          <h2>
            Order {order.number} · {order.customer ?? "Walk-in"}
          </h2>
          <IconButton label="Back to Orders" icon={<X />} onClick={onClose} />
        </div>
        <ul className={styles.bill} aria-label="Items">
          {order.groups
            .filter((g) => g.status !== "cancelled")
            .flatMap((g) =>
              g.items.flatMap((i, index) => {
                const left = Number(i.quantity) - Number(i.removed_quantity ?? 0);
                if (left <= 0) return [];
                return (
                  <li key={`${g.id}-${index}`}>
                    <span>
                      <strong>{i.name}</strong>
                      <small>
                        {[i.variant === "Regular" ? null : i.variant, ...i.modifiers].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span>{i.unit === "each" ? `${left}×` : formatWeight(left, i.unit)}</span>
                    <Money
                      cents={Math.round((i.line_total_cents * left) / Number(i.quantity))}
                      className={styles.price}
                    />
                  </li>
                );
              }),
            )}
        </ul>
      </section>
      <PayPad
        rows={
          whole
            ? // The items' prices here have their tax in them.
              [{ label: "Tax included", cents: order.tax_cents }]
            : [
                { label: "Order total", cents: order.total_cents },
                { label: "Taken out or paid", cents: order.total_cents - due, kind: "savings" },
              ]
        }
        totalCents={due}
        message={message}
        disabled={offline}
        pending={pending}
        onTouch={() => setError(null)}
        onPay={({ method, receivedCents }) => {
          setPending(true);
          onSending(true);
          setError(null);
          void recordPayment(order.id, method, due, method === "cash" ? (receivedCents ?? due) : null)
            .catch((): PosFailure => ({
              ok: false,
              message: "We could not confirm the payment. Look at the order in Orders before trying again.",
            }))
            .then((result) => {
              setPending(false);
              onSending(false);
              if (result.ok) onPaid(result.order);
              else if (result.locked || result.till) onFailure(result);
              else setError(result.message);
            });
        }}
      />
    </>
  );
}
