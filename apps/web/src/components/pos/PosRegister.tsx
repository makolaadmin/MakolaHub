"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronsUpDown, ClipboardList, LayoutGrid, Link2, Lock, LogOut, Plus, WifiOff } from "lucide-react";
import { Button, ConfirmDialog, Menu, Notice, SegmentedControl } from "@makola/ui";
import {
  ActionButton,
  CartLine,
  CartPanel,
  PosLogo,
  ProductTile,
  Rail,
  RailHeading,
  RailItem,
  SearchField,
  TotalsBox,
  type TotalsRow,
} from "@makola/ui/pos";
import {
  addLine,
  cartDivisions,
  formatWeight,
  itemCount,
  lineCents,
  lineFor,
  methodFor,
  replaceLine,
  setQuantity,
  sharedSlots,
  type PosCartLine,
} from "@/lib/pos/cart";
import { lockRegister, quoteOrder, touchRegister, type PosFailure } from "@/lib/pos/actions";
import { formatCents } from "@/lib/catalogue/paths";
import { signOutStaff } from "@/lib/auth/staff-actions";
import type {
  DivisionCode,
  PosAddon,
  PosCatalogue,
  PosItem,
  PosOrder,
  PosQuote,
  PosRegisterInfo,
} from "@/lib/pos/types";
import { CategoryIcon } from "@/components/kitchen/CategoryIcon";
import {
  addsDirectly,
  displayPrice,
  savingLabel,
  searchRank,
  topCategories,
  soldOut,
  variantSellable,
} from "./catalogue";
import { PosCheckout } from "./PosCheckout";
import { PosLock } from "./PosLock";
import { PosOptionsDialog } from "./PosOptionsDialog";
import { NO_DETAILS, PosOrderDetails, type DetailField, type OrderDetails } from "./PosOrderDetails";
import { PosOrders, type OrdersView } from "./PosOrders";
import { PosSentCard } from "./PosSentCard";
import type { LiveSource } from "./useLive";
import styles from "./register.module.css";

export interface PosTileItem extends PosItem {
  /** The public Storage URL, mapped on the server. */
  readonly image_url: string | null;
}

interface Props {
  readonly info: PosRegisterInfo;
  readonly catalogue: { readonly items: readonly PosTileItem[]; readonly categories: PosCatalogue["categories"] };
  readonly live: LiveSource;
  /** From `?division=`: the division the register opens on, when the cashier sells for more than one. */
  readonly initialDivision?: DivisionCode | null;
}

type Panel = "cart" | "checkout" | "sent" | "orders";
type DivisionFilter = "all" | DivisionCode;

/** One list, so the row above the menu is not redrawn for a new empty one. */
const NOTHING_WRONG: readonly DetailField[] = [];

/** "Ama Unified" → "AU". */
const initials = (name: string) => {
  const words = name.trim().split(/\s+/);
  return [words[0], words.length > 1 ? words.at(-1) : ""]
    .map((w) => w?.[0] ?? "")
    .join("")
    .toUpperCase();
};

/** Activity is reported to the server at most this often (the lock itself is server-side). */
const TOUCH_EVERY_MS = 60_000;

/**
 * The POS register (UI_UX §3.3–3.7, FR-P-01…16): categories on the rail, the
 * menu, and the cart grouped by division. One order can hold Kitchen and Store
 * items; the server splits it into one fulfillment group per division. Totals
 * are always the server's quote (ADR-005). The register locks after the idle
 * minutes the server gives; the database refuses a locked session too.
 */
export function PosRegister({ info, catalogue, live, initialDivision = null }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const outletDivisions = useMemo(() => new Set(info.outlets.map((o) => o.division_id)), [info.outlets]);
  // Only items the cashier may sell (the server checks again on every order).
  const items = useMemo(
    () => catalogue.items.filter((i) => outletDivisions.has(i.division_id)),
    [catalogue.items, outletDivisions],
  );
  const divisions = useMemo(
    () => (["kitchen", "store"] as const).filter((d) => info.outlets.some((o) => o.division_code === d)),
    [info.outlets],
  );
  const multi = divisions.length > 1;

  const [division, setDivision] = useState<DivisionFilter>(
    initialDivision && divisions.includes(initialDivision) && multi ? initialDivision : "all",
  );
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<PosCartLine[]>([]);
  // Who the order is for and when they collect it (the row above the menu).
  const [details, setDetails] = useState<OrderDetails>(NO_DETAILS);
  const [wrong, setWrong] = useState<readonly DetailField[]>([]);
  const findRef = useRef<HTMLFormElement>(null);
  const [target, setTarget] = useState<{ item: PosItem; line?: PosCartLine } | null>(null);
  const [panel, setPanel] = useState<Panel>("cart");
  const [sent, setSent] = useState<PosOrder | null>(null);
  const [ordersView, setOrdersView] = useState<OrdersView>("mine");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [locked, setLocked] = useState(info.locked);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [quote, setQuote] = useState<PosQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // Items added to an open order (FR-C-35, ADR-080): the next order is its add-on.
  const [addon, setAddon] = useState<PosAddon | null>(null);

  const onFailure = useCallback(
    (failure: PosFailure) => {
      if (failure.locked) {
        setLocked(true);
        return;
      }
      if (failure.till) {
        // The page shows the till screen once the server sees no registered till.
        router.refresh();
      }
      setNotice(failure.message);
    },
    [router],
  );

  // ── Connection (the register never claims to work offline: ADR-039) ──────
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // ── Idle lock (FR-P-16) ───────────────────────────────────────────────────
  const menuRef = useRef<HTMLDivElement>(null);
  const activity = useRef({ last: 0, touched: 0 });
  useEffect(() => {
    activity.current = { last: Date.now(), touched: Date.now() };
  }, []);
  useEffect(() => {
    if (locked) return;
    const idleMs = Math.max(1, info.idle_minutes) * 60_000;
    const onActivity = () => {
      const now = Date.now();
      activity.current.last = now;
      if (now - activity.current.touched < TOUCH_EVERY_MS) return;
      activity.current.touched = now;
      void touchRegister().then((result) => {
        if (!result.ok && result.locked) setLocked(true);
      });
    };
    const check = window.setInterval(() => {
      if (Date.now() - activity.current.last >= idleMs) {
        setLocked(true);
        void lockRegister();
      }
    }, 15_000);
    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity);
    return () => {
      window.clearInterval(check);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [locked, info.idle_minutes]);

  function lockNow() {
    setLocked(true);
    void lockRegister();
  }

  const onUnlocked = useCallback(() => {
    const now = Date.now();
    activity.current = { last: now, touched: now };
    setLocked(false);
    router.refresh();
  }, [router]);

  // ── Live data: fresh stock in the menu ────────────────────────────────────
  const locationId = info.location?.id ?? "";
  // Stock and availability: the page reloads its catalogue every minute while visible.
  useEffect(() => {
    if (locked || offline) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [locked, offline, router]);
  // A failure message stays for a while, then gives the space back.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // ── Menu ──────────────────────────────────────────────────────────────────
  const visibleCategories = useMemo(() => {
    const used = new Set(
      items.filter((i) => division === "all" || i.division_code === division).flatMap((i) => i.category_ids),
    );
    return topCategories(
      catalogue.categories.filter((c) => used.has(c.id) && (division === "all" || c.division_code === division)),
    );
  }, [items, catalogue.categories, division]);

  const term = search.trim().toLowerCase();
  const shown = useMemo(() => {
    // The rail lists five categories: any other is found by its name.
    const named = new Set(
      term ? catalogue.categories.filter((c) => c.name.toLowerCase().includes(term)).map((c) => c.id) : [],
    );
    const byName = (i: PosItem) => i.name.toLowerCase().includes(term);
    const rank = (i: PosItem) => (byName(i) ? searchRank(i.name, term) : 3);
    return [...items]
      .filter((i) => division === "all" || i.division_code === division)
      .filter((i) => category === "all" || i.category_ids.includes(category))
      .filter((i) => !term || byName(i) || i.category_ids.some((id) => named.has(id)))
      .sort(
        (a, b) =>
          Number(soldOut(a)) - Number(soldOut(b)) ||
          (term ? rank(a) - rank(b) : 0) ||
          Number(b.is_featured) - Number(a.is_featured) ||
          a.sort_order - b.sort_order ||
          a.name.localeCompare(b.name),
      );
  }, [items, catalogue.categories, division, category, term]);
  const categoryName = category === "all" ? null : (catalogue.categories.find((c) => c.id === category)?.name ?? null);
  const divisionName = (code: DivisionCode) =>
    info.outlets.find((o) => o.division_code === code)?.division_name ?? code;
  const divisionLabel = (code: DivisionCode) => divisionName(code).replace(/^Makola\s+/, "");

  /** Each category opens at its first item, whatever the last one was scrolled to. */
  function pickCategory(id: string) {
    setCategory(id);
    menuRef.current?.scrollTo({ top: 0 });
  }

  function pickDivision(next: DivisionFilter) {
    setDivision(next);
    pickCategory("all");
  }

  function startEditing() {
    // A sent card gives way to the next order as soon as the cashier adds an item.
    if (panel === "sent") {
      setPanel("cart");
      setSent(null);
    }
  }

  function tap(item: PosItem) {
    if (soldOut(item)) return;
    startEditing();
    if (addsDirectly(item)) {
      const variant = item.variants.find(variantSellable)!;
      setLines((current) =>
        addLine(current, lineFor({ item, variantId: variant.variant_id, modifierIds: [], note: null, quantity: 1 })),
      );
      return;
    }
    setTarget({ item });
  }

  /** Enter in the search adds the first match, so a whole order can be typed without the mouse. */
  function addFirstMatch() {
    const first = shown.find((i) => !soldOut(i));
    if (!term || !first) return;
    setSearch("");
    tap(first);
  }

  // ── Order details ─────────────────────────────────────────────────────────
  const changeDetails = useCallback(
    (next: Partial<OrderDetails>) => setDetails((current) => ({ ...current, ...next })),
    [],
  );
  // Collected later: the cart's outlets, or every outlet while it is empty. Store items of a
  // walk-in sale are handed over at once, so they have no pickup time.
  const inCart = cartDivisions(lines);
  const collected = info.outlets.filter(
    (o) => (!inCart.length || inCart.includes(o.division_code)) && methodFor(o, details.orderType) === "pickup",
  );
  const slots = sharedSlots(collected);
  const pickupAt = Object.fromEntries(info.outlets.map((o) => [o.division_id, details.slot]));

  // ── Cart ──────────────────────────────────────────────────────────────────
  const itemByOffering = useMemo(() => new Map(items.map((i) => [i.offering_id, i])), [items]);
  const unavailable = (line: PosCartLine): string | undefined => {
    const item = itemByOffering.get(line.offeringId);
    const variant = item?.variants.find((v) => v.variant_id === line.variantId);
    if (!item || !variant || !variant.is_available) return "No longer available";
    if (!variantSellable(variant)) return "Sold out";
    // Two lines of one item (two weighings, or different notes) share its stock.
    const wanted = lines.reduce(
      (sum, l) => sum + (l.variantId === line.variantId && l.offeringId === line.offeringId ? l.quantity : 0),
      0,
    );
    if (variant.stock !== null && variant.stock < Math.round(wanted * 1000) / 1000)
      return `Only ${variant.stock}${line.unit ? ` ${line.unit}` : ""} left`;
    return undefined;
  };
  const blocked = lines.some((l) => unavailable(l));
  const count = itemCount(lines);

  // The cart's total is the server's quote of a walk-in sale (checkout re-quotes its own choices).
  const quoteRef = useRef({ lines, info, onFailure, orderType: details.orderType, pickupAt });
  useEffect(() => {
    quoteRef.current = { lines, info, onFailure, orderType: details.orderType, pickupAt };
  });
  const cartKey = lines.map((l) => `${l.key}×${l.quantity}`).join(",");
  const quoteKey = cartKey && `${cartKey}|${details.orderType}|${details.slot ?? ""}`;
  useEffect(() => {
    if (!quoteKey || locked) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const { lines: cart, info: register, onFailure: fail, orderType, pickupAt: at } = quoteRef.current;
      const result = await quoteOrder(cart, [...register.outlets], {
        locationId: register.location?.id ?? "",
        orderType,
        customer: null,
        pickupAt: at,
        note: null,
        confirmAfterCutoff: false,
      });
      if (cancelled) return;
      if (result.ok) {
        setQuote(result.quote);
        setQuoteError(null);
      } else if (result.locked || result.till) {
        fail(result);
      } else {
        setQuote(null);
        setQuoteError(result.message);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [quoteKey, locked]);
  // An emptied cart forgets its total, so the next order never starts with the last one's.
  if (!cartKey && (quote || quoteError)) {
    setQuote(null);
    setQuoteError(null);
  }
  const shownQuote = quoteKey ? quote : null;

  const totals: TotalsRow[] = shownQuote
    ? [
        // Offers are already in the line prices, so the subtotal is after them (ADR-079).
        { label: "Subtotal", cents: shownQuote.subtotal_cents - shownQuote.offers_cents },
        ...(shownQuote.discount_cents - shownQuote.offers_cents > 0
          ? [
              {
                label: savingLabel(shownQuote),
                cents: shownQuote.discount_cents - shownQuote.offers_cents,
                kind: "savings" as const,
              },
            ]
          : []),
        { label: "Tax", cents: shownQuote.tax_cents },
        ...(shownQuote.fee_cents > 0 ? [{ label: "Fees", cents: shownQuote.fee_cents }] : []),
        { label: "Total", cents: shownQuote.total_cents, kind: "total" as const },
      ]
    : [];

  function clearCart() {
    setConfirmClear(false);
    setLines([]);
    setAddon(null);
    setDetails(NO_DETAILS);
    if (panel === "checkout") setPanel("cart");
  }

  function placed(order: PosOrder) {
    setSent(order);
    setLines([]);
    setAddon(null);
    setDetails(NO_DETAILS);
    setPanel("sent");
  }

  function startAddon(next: PosAddon) {
    setAddon(next);
    // An add-on keeps the original's pickup time when that time is still offered.
    const kept = info.outlets.map((o) => next.pickupAt[o.division_id]).find((at) => at !== undefined);
    const offered = kept && info.outlets.some((o) => o.slots.includes(kept)) ? kept : null;
    setDetails({ ...NO_DETAILS, slot: offered });
    setSent(null);
    setPanel("cart");
  }

  function openOrders(view: OrdersView, focus: string | null = null) {
    setOrdersView(view);
    setFocusId(focus);
    setPanel("orders");
  }

  const cartGroups = cartDivisions(lines).map((code) => {
    const outlet = info.outlets.find((o) => o.division_code === code);
    const method = outlet ? methodFor(outlet, "pos") : null;
    return {
      code,
      name: divisionName(code),
      how: method === "counter_handover" ? "Handed over now" : "Pickup",
      lines: lines.filter((l) => l.divisionCode === code),
    };
  });

  const terminalLabel = info.terminal?.name ?? (info.location?.terminal_required ? "No till" : "Any device");

  return (
    <div className={styles.register}>
      <Rail
        label="Menu categories"
        className={styles.rail}
        header={
          <div className={styles.railLogo}>
            <PosLogo />
          </div>
        }
        footer={
          <Menu
            className={styles.account}
            label={`Account of ${info.staff.name}`}
            align="start"
            trigger={
              <>
                <span className={styles.avatar} aria-hidden="true">
                  {initials(info.staff.name)}
                </span>
                <span className={styles.who}>
                  <span className={styles.whoName}>{info.staff.name}</span>
                  <span className={styles.whoTill}>{terminalLabel}</span>
                </span>
                <ChevronsUpDown className={styles.whoMore} aria-hidden="true" />
              </>
            }
            items={[
              { label: "Lock register", icon: <Lock />, onSelect: lockNow },
              { separator: true },
              { label: "Sign out", icon: <LogOut />, onSelect: () => startTransition(() => signOutStaff()) },
            ]}
          />
        }
      >
        <RailItem icon={<LayoutGrid />} label="All" pressed={category === "all"} onClick={() => pickCategory("all")} />
        {visibleCategories.map((c, index) => [
          // In the all-divisions view, each division's categories sit under its name.
          multi && division === "all" && visibleCategories[index - 1]?.division_code !== c.division_code ? (
            <RailHeading key={`h-${c.division_code}`}>{divisionLabel(c.division_code)}</RailHeading>
          ) : null,
          <RailItem
            key={c.id}
            icon={<CategoryIcon name={c.icon} />}
            label={c.name}
            pressed={category === c.id}
            onClick={() => pickCategory(c.id)}
          />,
        ])}
      </Rail>

      <PosOrderDetails
        details={details}
        onChange={changeDetails}
        locationId={locationId}
        canFind={info.can_find_customers}
        timezone={info.location?.timezone ?? "America/Chicago"}
        slots={slots}
        openNow={collected.every((o) => o.open)}
        wrong={panel === "checkout" ? wrong : NOTHING_WRONG}
        addon={addon}
        tools={
          <div className={styles.shortcuts}>
            <button
              type="button"
              className={styles.shortcut}
              aria-label="Orders"
              aria-pressed={panel === "orders"}
              onClick={() => (panel === "orders" ? setPanel("cart") : openOrders("mine"))}
            >
              <ClipboardList aria-hidden="true" />
              <span className={styles.shortcutLabel}>Orders</span>
            </button>
          </div>
        }
        status={
          <span className={styles.status} data-state={offline ? "offline" : "online"} role="status">
            {offline ? "Offline" : "Online"}
          </span>
        }
        onDone={() => findRef.current?.querySelector("input")?.focus()}
        onFailure={onFailure}
      />

      <div className={styles.banner}>
        {offline ? (
          <p className={styles.offline} role="alert">
            <WifiOff aria-hidden="true" size={18} />
            No connection. Orders cannot be sent: use the paper fallback and enter them when the connection returns.
          </p>
        ) : null}
        {addon ? (
          <div className={styles.addonBanner} role="status">
            <Link2 aria-hidden="true" size={18} />
            <span>
              Adding to order <strong>{addon.number}</strong>
              {addon.customer ? ` · ${addon.customer}` : ""}. It goes to the kitchen as its own ticket and is paid on
              its own.
            </span>
            <Button
              size="sm"
              onClick={() => {
                setAddon(null);
                setDetails(NO_DETAILS);
              }}
            >
              Stop adding
            </Button>
          </div>
        ) : null}
        {notice ? (
          <Notice tone="bad" live className={styles.cartNotice}>
            {notice}
          </Notice>
        ) : null}
      </div>

      <section className={styles.menu} aria-labelledby="pos-menu-title">
        <div className={styles.chips}>
          <h2 id="pos-menu-title" className={styles.visuallyHidden}>
            {term
              ? `Results for “${search.trim()}”`
              : (categoryName ?? (division === "all" ? "All items" : divisionName(division)))}
          </h2>
          <form
            ref={findRef}
            className={styles.find}
            onSubmit={(event) => {
              event.preventDefault();
              addFirstMatch();
            }}
          >
            <SearchField label="Search the menu" placeholder="Search items" value={search} onChange={setSearch} />
          </form>
          {multi ? (
            <SegmentedControl<DivisionFilter>
              label="Division"
              className={styles.divisions}
              value={division}
              onChange={pickDivision}
              options={[
                { value: "all", label: "All" },
                ...divisions.map((d) => ({ value: d as DivisionFilter, label: divisionLabel(d) })),
              ]}
            />
          ) : null}
        </div>
        <div ref={menuRef} className={styles.menuScroll}>
          {shown.length ? (
            <div className={styles.grid}>
              {shown.map((item) => {
                const price = displayPrice(item);
                const only = item.variants.length === 1 ? item.variants[0] : undefined;
                return (
                  <div key={item.offering_id} className={styles.tileWrap} data-division={item.division_code}>
                    <ProductTile
                      name={item.name}
                      priceCents={price.cents}
                      fromPrice={price.from}
                      compareAtCents={price.compareAt ?? undefined}
                      offer={price.offer ?? undefined}
                      unit={price.unit ?? undefined}
                      detail={
                        only && !price.unit && item.division_code === "store" && only.name !== "Regular"
                          ? only.name
                          : undefined
                      }
                      popular={item.is_featured}
                      soldOut={soldOut(item)}
                      division={multi && division === "all" ? divisionLabel(item.division_code) : undefined}
                      photo={
                        item.image_url ? (
                          // Storage images are already sized (900px WebP).
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.image_url}
                            alt=""
                            loading="lazy"
                            width={450}
                            height={450}
                            className={styles.tilePhoto}
                          />
                        ) : undefined
                      }
                      placeholderIcon={
                        <CategoryIcon
                          name={catalogue.categories.find((c) => item.category_ids.includes(c.id))?.icon ?? null}
                        />
                      }
                      onSelect={() => tap(item)}
                    />
                    {/* The Kitchen's round +: the whole card is the button, so this only shows it. */}
                    {soldOut(item) ? null : (
                      <span className={styles.plus} aria-hidden="true">
                        <Plus />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className={styles.empty}>{term ? "Nothing on the menu matches that search." : "Nothing here yet."}</p>
          )}
        </div>
      </section>

      <div className={styles.cart}>
        {panel === "sent" && sent ? (
          <div className={styles.sentPanel}>
            <PosSentCard
              info={info}
              order={sent}
              live={live}
              onChange={setSent}
              onNewOrder={() => {
                setSent(null);
                setPanel("cart");
              }}
              onViewOrder={() => openOrders("mine", sent.id)}
              onFailure={onFailure}
            />
          </div>
        ) : (
          <CartPanel
            className={styles.cartPanel}
            empty={multi ? "Tap an item to start the order." : undefined}
            count={count}
            onClear={() => setConfirmClear(true)}
            footer={
              lines.length ? (
                <>
                  {quoteError ? (
                    <Notice tone="bad" className={styles.cartNotice}>
                      {quoteError}
                    </Notice>
                  ) : null}
                  {shownQuote ? <TotalsBox rows={totals} /> : <p className={styles.quoting}>Working out the total…</p>}
                  {/* Stays, switched off, while checkout is open: the totals must not drop. */}
                  <ActionButton
                    label={addon ? `Add to ${addon.number}` : "Checkout"}
                    totalCents={panel === "checkout" ? undefined : shownQuote?.total_cents}
                    disabled={panel === "checkout" || blocked || offline || !shownQuote}
                    onClick={() => setPanel("checkout")}
                  />
                </>
              ) : null
            }
          >
            {cartGroups.map((group) => [
              multi ? (
                <li key={`head-${group.code}`} className={styles.subhead}>
                  <span>
                    {group.name} · {itemCount(group.lines)}
                  </span>
                  <span>{group.how}</span>
                </li>
              ) : null,
              ...group.lines.map((line) => {
                const item = itemByOffering.get(line.offeringId);
                const each = line.unit ? `${formatCents(line.unitCents)} / ${line.unit}` : null;
                const options = [each, line.variantName, ...line.modifierNames].filter(Boolean).join(", ");
                return (
                  <CartLine
                    key={line.key}
                    name={line.name}
                    options={options || undefined}
                    note={line.note ?? undefined}
                    priceCents={lineCents(line)}
                    quantity={line.quantity}
                    measure={line.unit ? formatWeight(line.quantity, line.unit) : undefined}
                    unavailableReason={unavailable(line)}
                    onQuantityChange={(q) => setLines((current) => setQuantity(current, line.key, q))}
                    onRemove={() => setLines((current) => setQuantity(current, line.key, 0))}
                    onEdit={item && !addsDirectly(item) ? () => setTarget({ item, line }) : undefined}
                  />
                );
              }),
            ])}
          </CartPanel>
        )}
      </div>

      {panel === "checkout" && lines.length ? (
        <PosCheckout
          info={info}
          lines={lines}
          details={details}
          onDetails={changeDetails}
          onWrong={setWrong}
          offline={offline}
          addon={addon}
          onClose={() => setPanel("cart")}
          onPlaced={placed}
          onFailure={onFailure}
        />
      ) : null}

      {panel === "orders" ? (
        <PosOrders
          info={info}
          live={live}
          view={ordersView}
          focusId={focusId}
          onView={setOrdersView}
          onClose={() => setPanel(sent ? "sent" : "cart")}
          onFailure={onFailure}
          onAddItems={startAddon}
        />
      ) : null}

      <PosOptionsDialog
        target={target}
        onClose={() => setTarget(null)}
        onSave={(line, replacing) => {
          startEditing();
          setLines((current) => (replacing ? replaceLine(current, replacing, line) : addLine(current, line)));
          setTarget(null);
        }}
        onRemove={(key) => {
          setLines((current) => setQuantity(current, key, 0));
          setTarget(null);
        }}
      />

      <ConfirmDialog
        open={confirmClear}
        title="Clear this order?"
        body="The items and the customer's details are removed. Nothing has been sent yet."
        confirmLabel="Clear order"
        cancelLabel="Keep items"
        tone="danger"
        onConfirm={clearCart}
        onCancel={() => setConfirmClear(false)}
      />

      {locked ? <PosLock name={info.staff.name} username={info.staff.username} onUnlocked={onUnlocked} /> : null}
    </div>
  );
}
