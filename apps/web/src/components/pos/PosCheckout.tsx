"use client";

import { useImperativeHandle, useState, type ReactNode, type Ref, type RefObject } from "react";
import { Plus, X } from "lucide-react";
import { IconButton } from "@makola/ui";
import type { PosFailure } from "@/lib/pos/actions";
import { itemCount, lineFor, type OrderDetails, type PosCartLine } from "@/lib/pos/cart";
import { isBarcode } from "@/lib/barcode";
import { findCode, onlyWeighed } from "@/lib/pos/checkout";
import { activeSale, isEmpty, MAX_SALES, type Sales } from "@/lib/pos/sales";
import type { PosAddon, PosCategory, PosRegisterInfo } from "@/lib/pos/types";
import { addsDirectly, menuItems, readCode, soldOut, variantSellable } from "./catalogue";
import { ChangeScreen, type PaidSale } from "./ChangeScreen";
import { CheckoutSale, type Entry } from "./CheckoutSale";
import { PosMenuGrid, type PosTileItem } from "./PosMenuGrid";
import { PosOrders, type OrdersView } from "./PosOrders";
import type { LiveSource } from "./useLive";
import styles from "./checkout.module.css";

export type { PaidSale } from "./ChangeScreen";

/** What the top bar asks of the sale. */
export interface CheckoutHandle {
  /** Enter in the scan box. */
  readonly enter: () => void;
  /** A scanned code, or one typed whole. False when it added nothing. */
  readonly scan: (code: string) => boolean;
  /** Close the menu, for Orders to open. */
  readonly rest: () => void;
}

interface Props {
  readonly ref: Ref<CheckoutHandle>;
  readonly scanRef: RefObject<HTMLInputElement | null>;
  readonly ordersRef: RefObject<HTMLButtonElement | null>;
  /** The category open over the sale, "all", or null: the sidebar chooses it. */
  readonly browse: string | null;
  readonly onBrowse: (category: string | null) => void;
  readonly search: string;
  readonly onSearch: (text: string) => void;
  readonly info: PosRegisterInfo;
  readonly items: readonly PosTileItem[];
  readonly categories: readonly PosCategory[];
  readonly live: LiveSource;
  readonly sales: Sales;
  readonly paid: PaidSale | null;
  readonly offline: boolean;
  readonly locked: boolean;
  readonly notice: string | null;
  readonly orders: { readonly view: OrdersView; readonly focus: string | null; readonly opened: number } | null;
  /** How many orders wait for money, as on the Orders button. */
  readonly unpaid: number;
  /** True while a payment is on its way: the sale must not change. */
  readonly sending: RefObject<boolean>;
  readonly slots: readonly string[] | null;
  readonly openNow: boolean;
  readonly unavailable: (line: PosCartLine) => string | undefined;
  readonly onNotice: (text: string | null) => void;
  readonly onOrders: (view: OrdersView | null, focus?: string | null) => void;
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
 * The till's Checkout side (ADR-096, design D): scan, Tender, done. The sale
 * is its own, never the order being taken on the Order side (ADR-158), and other sales wait in the
 * tabs. The scan box is in the
 * top bar, and the categories in the sidebar: both sides share them (PosTop, PosRegister).
 */
export function PosCheckout({
  ref,
  scanRef,
  ordersRef,
  browse,
  onBrowse,
  search,
  onSearch,
  info,
  items,
  categories,
  live,
  sales,
  paid,
  offline,
  locked,
  notice,
  orders,
  unpaid,
  sending,
  slots,
  openNow,
  unavailable,
  onNotice,
  onOrders,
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
  const [entry, setEntry] = useState<Entry | null>(null);

  // ── Adding ────────────────────────────────────────────────────────────────
  // A code on its way into the box is not a search for "0", "01", "012"…
  const term = /^\d+$/.test(search.trim()) ? "" : search.trim();
  const shown = menuItems(items, categories, {
    division: "all",
    category: term ? "all" : (browse ?? "all"),
    search: term,
  });

  /** Back to the sale, whatever is open. */
  const toSale = () => {
    onBrowse(null);
    onSearch("");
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

  function enter() {
    const text = search.trim();
    if (!text) return;
    if (isBarcode(text) || findCode(items, text)) {
      scan(text);
      return;
    }
    onSearch("");
    if (busy()) return;
    const first = menuItems(items, categories, { division: "all", category: "all", search: text }).find(
      (i) => !soldOut(i),
    );
    if (first) choose(first);
    else onNotice(`Nothing matches “${text}”.`);
  }

  function scan(code: string): boolean {
    onSearch("");
    if (busy()) return false;
    const read = readCode(items, code);
    if ("problem" in read) {
      onNotice(read.problem);
      return false;
    }
    if ("choose" in read) {
      choose(read.choose);
    } else {
      toSale();
      onNotice(null);
      setEntry(null);
      onAdd(read.line);
    }
    return true;
  }

  useImperativeHandle(ref, () => ({
    enter,
    scan,
    rest: () => onBrowse(null),
  }));

  const browsing = !orders && (browse !== null || term !== "");
  const title = term
    ? shown.length
      ? `Results for “${term}”`
      : `Nothing matches “${term}”.`
    : (categories.find((c) => c.id === browse)?.name ?? "All items");
  const showsPaid = paid !== null && !browsing && !orders && !entry;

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
  if (showsPaid) {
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
        onQuantity={(key, quantity) => {
          onNotice(null);
          if (entry?.kind === "line" && entry.key === key) setEntry(null);
          onQuantity(key, quantity);
        }}
        onOptions={onOptions}
        onDetails={onDetails}
        onNewKey={onNewKey}
        onSending={onSending}
        onPaid={(order) => onPaid({ order, fromSale: true, payments: order.payments })}
        onHold={sales.list.length < MAX_SALES ? onNewSale : null}
        onStopAddon={onStopAddon}
        onFailure={onFailure}
      />
    );
  }

  return (
    <main className={styles.main} data-over={orders || browsing ? "" : undefined}>
      {orders ? (
        <div className={styles.over}>
          <PosOrders
            key={orders.opened}
            info={info}
            live={live}
            view={orders.view}
            focusId={orders.focus}
            unpaid={unpaid}
            onView={(view) => onOrders(view)}
            onClose={() => {
              onOrders(null);
              ordersRef.current?.focus();
            }}
            onFailure={onFailure}
            onAddItems={onAddItems}
            offline={offline}
            onSending={onSending}
            onPaid={(order, payments) => {
              onNotice(null);
              onNext();
              onOrders(null);
              onPaid({ order, fromSale: false, payments });
            }}
          />
        </div>
      ) : browsing ? (
        <section className={styles.over} aria-label={term ? `Results for “${term}”` : title}>
          <div className={styles.head}>
            <h2>{title}</h2>
            <IconButton
              label="Back to the sale"
              icon={<X />}
              onClick={() => {
                onBrowse(null);
                onSearch("");
              }}
            />
          </div>
          <div key={browse} className={styles.grid}>
            <PosMenuGrid items={shown} categories={categories} onTap={choose} />
          </div>
        </section>
      ) : null}
      {body}
    </main>
  );
}
