"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { ChefHat, LayoutGrid, Link2, Lock, LogOut, Monitor, ShoppingBasket, WifiOff } from "lucide-react";
import { Button, ConfirmDialog, Notice, SegmentedControl, type MenuEntry } from "@makola/ui";
import { CartPanel, PhotoCartLine, Rail, RailHeading, RailItem } from "@makola/ui/pos";
import { CUSTOMER_SCREEN_PATH, CustomerFeed, saleLines } from "@/lib/pos/customer-screen";
import {
  addLine,
  cartDivisions,
  formatWeight,
  itemCount,
  lineCents,
  lineFor,
  lineSize,
  methodFor,
  NO_DETAILS,
  replaceLine,
  setQuantity,
  sharedSlots,
  type OrderDetails,
  type PosCartLine,
} from "@/lib/pos/cart";
import { isBarcode } from "@/lib/barcode";
import { findCode } from "@/lib/pos/checkout";
import { newKey } from "@/lib/pos/key";
import {
  activeSale,
  changeActive,
  clearSale,
  firstSale,
  nextCustomer,
  openSale,
  startSale,
  takeOrder,
  MAX_SALES,
  type Sales,
} from "@/lib/pos/sales";
import { listOrders, lockRegister, touchRegister, type PosFailure } from "@/lib/pos/actions";
import { formatCents } from "@/lib/catalogue/paths";
import { signOutStaff } from "@/lib/auth/staff-actions";
import type { DivisionCode, PosAddon, PosCatalogue, PosOrder, PosRegisterInfo } from "@/lib/pos/types";
import { CategoryIcon } from "@/components/kitchen/CategoryIcon";
import { addsDirectly, menuItems, readCode, topCategories, soldOut, variantSellable } from "./catalogue";
import { PosCheckout, type CheckoutHandle, type PaidSale } from "./PosCheckout";
import { PosLock } from "./PosLock";
import { PosMenuGrid, type PosTileItem } from "./PosMenuGrid";
import { PosOptionsDialog } from "./PosOptionsDialog";
import { PosOrderDetails, type DetailField } from "./PosOrderDetails";
import { PosOrders, type OrdersView } from "./PosOrders";
import { PosSentCard } from "./PosSentCard";
import { PosSubmit } from "./PosSubmit";
import { PosTop } from "./PosTop";
import { CustomerFeedContext } from "./customer-feed";
import { PayPlaceContext, type LeavePayment } from "./pay-place";
import { SIDE_COOKIE, sideCookie, type Side } from "./till-side";
import { useLive, type LiveSource } from "./useLive";
import { soundRefused, useScanner } from "@/components/staff/useScanner";
import frame from "./checkout.module.css";
import styles from "./register.module.css";

interface Props {
  readonly info: PosRegisterInfo;
  readonly catalogue: { readonly items: readonly PosTileItem[]; readonly categories: PosCatalogue["categories"] };
  readonly live: LiveSource;
  /** From `?division=`: the division the register opens on, when the cashier sells for more than one. */
  readonly initialDivision?: DivisionCode | null;
  /** The side to open on. */
  readonly initialSide?: Side;
  /** The shop's payment codes for the customer's screen, by app (ADR-111). */
  readonly payCodes?: Readonly<Record<string, string>>;
  /** Names this sign-in and the till's own side: the cashier's choice lasts as long as it. */
  readonly stay?: string;
  /** On a shop server (ADR-133): the top bar shows the sync light. */
  readonly site?: boolean;
}

type Panel = "cart" | "sent";
type DivisionFilter = "all" | DivisionCode;

/** One list, so the row above the menu is not redrawn for a new empty one. */
const NOTHING_WRONG: readonly DetailField[] = [];
const NO_CODES = {};
const SCAN_WHILE_PAYING = "Finish the payment first.";

/** Activity is reported to the server at most this often (the lock itself is server-side). */
const TOUCH_EVERY_MS = 60_000;

/**
 * The POS register (UI_UX §3.3–3.7, FR-P-01…16): categories on the rail, the
 * menu, and the cart grouped by division. One order can hold Kitchen and Store
 * items; the server splits it into one fulfillment group per division. Totals
 * are always the server's quote (ADR-005). The register locks after the idle
 * minutes the server gives; the database refuses a locked session too.
 */
export function PosRegister({
  info,
  catalogue,
  live,
  initialDivision = null,
  initialSide = "order",
  payCodes = NO_CODES,
  stay = "",
  site = false,
}: Props) {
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
  // Checkout takes payment, so only who may record one has it.
  const canCheckout = info.outlets.some((o) => o.can_record_payment);
  const [side, setSide] = useState<Side>(canCheckout ? initialSide : "order");
  // Each side has its own cart (ADR-158), so a customer can be checked out while an order is being
  // taken: the order on the Order side, and Checkout's sale with those waiting (ADR-096).
  const [taking, setTaking] = useState<Sales>(() => firstSale(newKey()));
  const [counter, setCounter] = useState<Sales>(() => firstSale(newKey()));
  const setSales = side === "checkout" ? setCounter : setTaking;
  const sale = activeSale(side === "checkout" ? counter : taking);
  const { lines, details, addon } = sale;
  const newRequestKey = useCallback(
    () => setSales((current) => changeActive(current, (s) => ({ ...s, key: newKey() }))),
    [setSales],
  );
  const setLines = (change: (lines: readonly PosCartLine[]) => readonly PosCartLine[]) =>
    setSales((current) => changeActive(current, (s) => ({ ...s, lines: change(s.lines) })));
  const [paid, setPaid] = useState<PaidSale | null>(null);
  /** The category open over the sale in Checkout, "all", or null for the sale itself. */
  const [browse, setBrowse] = useState<string | null>(null);
  const [wrong, setWrong] = useState<readonly DetailField[]>([]);
  const scanRef = useRef<HTMLInputElement>(null);
  const checkout = useRef<CheckoutHandle>(null);
  const [target, setTarget] = useState<{ item: PosTileItem; line?: PosCartLine } | null>(null);
  const [panel, setPanel] = useState<Panel>("cart");
  const [sent, setSent] = useState<PosOrder | null>(null);
  /** Orders, open in place of the menu; `opened` starts it afresh when another order is asked for. */
  const [orders, setOrders] = useState<{ view: OrdersView; focus: string | null; opened: number } | null>(null);
  const ordersButton = useRef<HTMLButtonElement>(null);
  const [locked, setLocked] = useState(info.locked);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // A payment stands in place of the page (ADR-109). The top bar and the sidebar go on working:
  // each first leaves the payment, which asks when money was already taken.
  const [payHost, setPayHost] = useState<HTMLElement | null>(null);
  const [paying, setPaying] = useState(false);
  const leavePayment = useRef<LeavePayment | null>(null);
  const claim = useCallback((leave: LeavePayment) => {
    leavePayment.current = leave;
    setPaying(true);
    return () => {
      leavePayment.current = null;
      setPaying(false);
    };
  }, []);
  const payNote = notice === SCAN_WHILE_PAYING ? notice : null;
  const payPlace = useMemo(() => ({ host: payHost, claim, note: payNote }), [payHost, claim, payNote]);
  const away = (then: () => void) => (leavePayment.current ? leavePayment.current(then) : then());
  // ── The customer's screen (ADR-111) ───────────────────────────────────────
  const [feed] = useState(() => new CustomerFeed());
  useEffect(() => feed.open(), [feed]);
  useEffect(() => {
    feed.set("locked", locked);
    feed.set("codes", payCodes);
  }, [feed, locked, payCodes]);
  // Whoever calls in is not at the counter.
  const atCounter = details.orderType !== "phone";
  useEffect(() => feed.set("lines", atCounter ? saleLines(lines, items) : null), [feed, atCounter, lines, items]);
  useEffect(() => {
    if (lines.length) feed.next();
  }, [feed, lines]);
  function openCustomerScreen() {
    // One window, whatever is asked: a second time shows it again.
    const screen = window.open(CUSTOMER_SCREEN_PATH, "makola-customer-screen", "popup,width=1280,height=720");
    if (screen) screen.focus();
    else setNotice("The browser stopped the customer screen. Allow pop-ups for this page, then try again.");
  }

  // An order on its way is sent as it was tapped: its cart does not change until the answer.
  const sending = useRef(false);
  const onSending = useCallback((now: boolean) => {
    sending.current = now;
  }, []);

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
  // All / Kitchen / Store stands over the menu, so only the Order side is filtered by it.
  const listed = side === "checkout" ? "all" : division;
  const visibleCategories = useMemo(() => {
    const used = new Set(
      items.filter((i) => listed === "all" || i.division_code === listed).flatMap((i) => i.category_ids),
    );
    return topCategories(
      catalogue.categories.filter((c) => used.has(c.id) && (listed === "all" || c.division_code === listed)),
    );
  }, [items, catalogue.categories, listed]);

  // A code on its way into the box is not a search for "0", "01", "012"…
  const term = /^\d+$/.test(search.trim()) ? "" : search.trim().toLowerCase();
  const shown = useMemo(
    () => menuItems(items, catalogue.categories, { division, category, search: term }),
    [items, catalogue.categories, division, category, term],
  );
  const categoryName = category === "all" ? null : (catalogue.categories.find((c) => c.id === category)?.name ?? null);
  const divisionName = (code: DivisionCode) =>
    info.outlets.find((o) => o.division_code === code)?.division_name ?? code;
  const divisionLabel = (code: DivisionCode) => divisionName(code).replace(/^Makola\s+/, "");

  /** Each category opens at its first item, whatever the last one was scrolled to. */
  function pickCategory(id: string) {
    setCategory(id);
    setOrders(null);
    menuRef.current?.scrollTo({ top: 0 });
  }

  /** In Checkout a category lies over the sale; the one that is open closes again. */
  function pickAtCounter(id: string) {
    setBrowse(browse === id && !orders ? null : id);
    setSearch("");
    setOrders(null);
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

  function tap(item: PosTileItem) {
    if (soldOut(item) || sending.current) return;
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

  /** A name typed in the box shows the menu again, whatever is open over it. */
  function find(text: string) {
    setSearch(text);
    if (text && orders) setOrders(null);
  }

  /** Enter: a typed code adds its item; a name adds the first match, so no mouse is needed. */
  function enter() {
    const text = search.trim();
    if (!text) return;
    if (isBarcode(text) || findCode(items, text)) {
      scanToOrder(text);
      return;
    }
    const first = shown.find((i) => !soldOut(i));
    if (!term || !first) return;
    setSearch("");
    tap(first);
  }

  /** A code on the Order side. False when it added nothing. */
  function scanToOrder(code: string): boolean {
    setSearch("");
    if (sending.current) {
      setNotice("The order is being sent. Scan it again after.");
      return false;
    }
    const read = readCode(items, code);
    if ("problem" in read) {
      setNotice(read.problem);
      return false;
    }
    setNotice(null);
    setOrders(null);
    if ("choose" in read) {
      tap(read.choose);
    } else {
      startEditing();
      setLines((current) => addLine(current, read.line));
    }
    return true;
  }

  /** A scan, wherever the cursor was (ADR-152). It adds to the sale in view, or says that it did not. */
  function scanned(code: string) {
    if (locked) return;
    const refuse = (why: string) => {
      setNotice(why);
      return false;
    };
    const added = document.querySelector("dialog[open]")
      ? refuse("Close the window, then scan again.")
      : paying
        ? refuse(SCAN_WHILE_PAYING)
        : side === "checkout"
          ? (checkout.current?.scan(code) ?? false)
          : scanToOrder(code);
    if (!added) soundRefused();
  }
  useScanner(scanned);

  // ── Order details ─────────────────────────────────────────────────────────
  const changeDetails = useCallback(
    (next: Partial<OrderDetails>) =>
      setSales((current) => changeActive(current, (s) => ({ ...s, details: { ...s.details, ...next } }))),
    [setSales],
  );
  // Collected later: the cart's outlets, or every outlet while it is empty. Store items of a
  // walk-in sale are handed over at once, so they have no pickup time.
  const inCart = cartDivisions(lines);
  const collected = info.outlets.filter(
    (o) => (!inCart.length || inCart.includes(o.division_code)) && methodFor(o, details.orderType) === "pickup",
  );
  const slots = sharedSlots(collected);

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

  function changeQuantity(key: string, quantity: number) {
    if (!sending.current) setLines((current) => setQuantity(current, key, quantity));
  }

  function clearCart() {
    setConfirmClear(false);
    setSales((current) => clearSale(current, newKey()));
  }

  function placed(order: PosOrder) {
    setSent(order);
    setSales((current) => clearSale(current, newKey()));
    setPanel("sent");
  }

  /** Items added to an open order (FR-C-35, ADR-080): the sale on the screen becomes its add-on. */
  function startAddon(next: PosAddon) {
    // An add-on keeps the original's pickup time when that time is still offered.
    const kept = info.outlets.map((o) => next.pickupAt[o.division_id]).find((at) => at !== undefined);
    const offered = kept && info.outlets.some((o) => o.slots.includes(kept)) ? kept : null;
    setSales((current) =>
      changeActive(current, (s) => ({ ...s, addon: next, details: { ...NO_DETAILS, slot: offered } })),
    );
    setPaid(null);
    setSent(null);
    setPanel("cart");
    setOrders(null);
  }

  const stopAddon = () =>
    setSales((current) => changeActive(current, (s) => ({ ...s, addon: null, details: NO_DETAILS })));

  function changeSide(next: Side) {
    if (sending.current) return;
    setSide(next);
    setOrders(null);
    setBrowse(null);
    setWrong([]);
    setSearch("");
    // For this sign-in only: the next one starts on the till's own side again (ADR-097).
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${SIDE_COOKIE}=${sideCookie(next, stay)}; path=/; samesite=lax${secure}`;
  }

  /** An order paid for before it leaves becomes a sale of its own in Checkout; Order is free for the next. */
  function moveToCheckout() {
    if (sending.current) return;
    const next = takeOrder(counter, activeSale(taking));
    if (!next) {
      setNotice(`${MAX_SALES} sales are waiting in Checkout. Finish one, then try again.`);
      return;
    }
    setCounter(next);
    setTaking((current) => clearSale(current, newKey()));
    setPaid(null);
    changeSide("checkout");
  }

  /** Checkout adds what was scanned last at the end, which it shows first. */
  function addAtCounter(line: PosCartLine) {
    setPaid(null);
    setSales(nextCustomer);
    setLines((current) => {
      const next = addLine(current, line);
      const touched = next.find((l) => l.key === line.key) ?? next.at(-1)!;
      return line.unit ? next : [...next.filter((l) => l !== touched), touched];
    });
  }

  function openOrders(view: OrdersView, focus: string | null = null) {
    setOrders((current) => ({ view, focus, opened: (current?.opened ?? 0) + 1 }));
  }

  // Unpaid orders, counted on the Orders button.
  const [unpaid, setUnpaid] = useState(0);
  const countUnpaid = () =>
    void listOrders({ locationId, scope: info.can_view_all ? "all" : "mine", unpaid: true, q: "" })
      .then((result) => {
        if (result.ok) setUnpaid(result.orders.length);
      })
      // The number is a help only; Orders says what went wrong.
      .catch(() => undefined);
  const onCountUnpaid = useEffectEvent(countUnpaid);
  useEffect(() => {
    if (!locked) onCountUnpaid();
  }, [locked, paid, sent]);
  useLive(live, countUnpaid, !locked, 60_000);

  const cartGroups = cartDivisions(lines).map((code) => {
    const outlet = info.outlets.find((o) => o.division_code === code);
    const method = outlet ? methodFor(outlet, details.orderType) : null;
    return {
      code,
      name: divisionLabel(code),
      how: method === "counter_handover" ? "Handed over now" : "Pickup",
      lines: lines.filter((l) => l.divisionCode === code),
    };
  });
  // Said once at the top when the whole order is picked up; otherwise each part says its own.
  const allPickup = cartGroups.every((g) => g.how === "Pickup");

  const terminalLabel = info.terminal?.name ?? (info.location?.terminal_required ? "No till" : "Any device");

  const accountItems: MenuEntry[] = [
    { label: "Lock register", icon: <Lock />, onSelect: lockNow },
    { label: "Customer screen", icon: <Monitor />, onSelect: openCustomerScreen },
    { separator: true },
    { label: "Sign out", icon: <LogOut />, onSelect: () => away(() => startTransition(() => signOutStaff())) },
  ];
  // Groceries a walk-in takes along are paid for before they leave (ADR-096).
  const inCartOutlets = info.outlets.filter((o) => inCart.includes(o.division_code));
  const paidFirst =
    inCartOutlets.some((o) => methodFor(o, details.orderType) === "counter_handover") &&
    inCartOutlets.every((o) => o.can_record_payment);

  // Checkout rings up a sale; items added to an earlier order go to that order on both sides.
  const noun = side === "checkout" && !addon ? "Sale" : "Order";
  const dialogs = (
    <>
      <PosOptionsDialog
        into={noun}
        target={target}
        onClose={() => setTarget(null)}
        onSave={(line, replacing) => {
          startEditing();
          if (replacing) setLines((current) => replaceLine(current, replacing, line));
          else if (side === "checkout") addAtCounter(line);
          else setLines((current) => addLine(current, line));
          setTarget(null);
        }}
        onRemove={(key) => {
          setLines((current) => setQuantity(current, key, 0));
          setTarget(null);
        }}
      />

      <ConfirmDialog
        open={confirmClear}
        title={`Clear this ${noun.toLowerCase()}?`}
        body="The items and the customer's details are removed. Nothing has been sent yet."
        confirmLabel={`Clear ${noun.toLowerCase()}`}
        cancelLabel="Keep items"
        tone="danger"
        onConfirm={clearCart}
        onCancel={() => setConfirmClear(false)}
      />

      {locked ? <PosLock name={info.staff.name} username={info.staff.username} onUnlocked={onUnlocked} /> : null}
    </>
  );

  const top = (
    <PosTop
      side={side}
      onSide={canCheckout ? (next) => away(() => changeSide(next)) : null}
      waiting={
        side === "checkout"
          ? itemCount(activeSale(taking).lines)
          : counter.list.reduce((sum, s) => sum + itemCount(s.lines), 0)
      }
      scanRef={scanRef}
      search={search}
      onSearch={(text) => {
        const show = () => (side === "checkout" ? setSearch : find)(text);
        if (text) away(show);
        else show();
      }}
      onEnter={() => (side === "checkout" ? checkout.current?.enter() : enter())}
      ordersRef={ordersButton}
      ordersOpen={orders !== null}
      onOrders={() =>
        away(() => {
          checkout.current?.rest();
          setSearch("");
          if (orders) setOrders(null);
          else openOrders(side === "checkout" ? "unpaid" : "mine");
        })
      }
      unpaid={unpaid}
      staffName={info.staff.name}
      till={terminalLabel}
      account={accountItems}
      offline={offline}
      locked={locked}
      paying={paying}
      site={site}
    />
  );

  // Both sides have it in the same place. On Order it filters the menu; in Checkout, which lists no
  // products, a category opens over the sale, and a second tap goes back to it (ADR-096).
  const open = orders || paying ? null : side === "checkout" ? browse : category;
  const pick = (id: string) => away(() => (side === "checkout" ? pickAtCounter(id) : pickCategory(id)));
  const rail = (className: string | undefined) => (
    <Rail label="Menu categories" className={className}>
      <RailItem icon={<LayoutGrid />} label="All" pressed={open === "all"} onClick={() => pick("all")} />
      {visibleCategories.map((c, index) => [
        // In the all-divisions view, each division's categories sit under its name.
        multi && listed === "all" && visibleCategories[index - 1]?.division_code !== c.division_code ? (
          <RailHeading key={`h-${c.division_code}`}>{divisionLabel(c.division_code)}</RailHeading>
        ) : null,
        <RailItem
          key={c.id}
          icon={<CategoryIcon name={c.icon} />}
          label={c.name}
          pressed={open === c.id}
          onClick={() => pick(c.id)}
        />,
      ])}
    </Rail>
  );

  const body =
    side === "checkout" ? (
      <div className={frame.counter}>
        {rail(frame.rail)}
        <PosCheckout
          browse={browse}
          onBrowse={setBrowse}
          ref={checkout}
          scanRef={scanRef}
          ordersRef={ordersButton}
          search={search}
          onSearch={setSearch}
          info={info}
          items={items}
          categories={catalogue.categories}
          live={live}
          sales={counter}
          paid={paid}
          offline={offline}
          locked={locked}
          notice={notice}
          orders={orders}
          unpaid={unpaid}
          sending={sending}
          slots={slots}
          openNow={collected.every((o) => o.open)}
          unavailable={unavailable}
          onNotice={setNotice}
          onOrders={(view, focus) => (view ? openOrders(view, focus) : setOrders(null))}
          onAdd={addAtCounter}
          onQuantity={changeQuantity}
          onOptions={(item, line) => setTarget({ item, line })}
          onDetails={changeDetails}
          onNewKey={newRequestKey}
          onSending={onSending}
          onPaid={(sold) => {
            if (sold.fromSale) feed.thank(sold.payments);
            setPaid(sold);
            if (sold.fromSale) setSales((current) => clearSale(current, newKey()));
          }}
          onNext={() => {
            setPaid(null);
            setSales(nextCustomer);
          }}
          onNewSale={() => {
            setPaid(null);
            setSales((current) => startSale(current, newKey()));
          }}
          onOpenSale={(id) => {
            setPaid(null);
            setSales((current) => openSale(current, id));
          }}
          onClear={() => setConfirmClear(true)}
          onAddItems={startAddon}
          onStopAddon={stopAddon}
          onFailure={onFailure}
        />
      </div>
    ) : (
      <div className={styles.register}>
        {rail(styles.rail)}
        <PosOrderDetails
          details={details}
          onChange={changeDetails}
          locationId={locationId}
          canFind={info.can_find_customers}
          timezone={info.location?.timezone ?? "America/Chicago"}
          slots={slots}
          openNow={collected.every((o) => o.open)}
          wrong={lines.length ? wrong : NOTHING_WRONG}
          addon={addon}
          onDone={() => {
            // The menu must be back before its search can take the keyboard.
            flushSync(() => setOrders(null));
            scanRef.current?.focus();
          }}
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
              <Button size="sm" onClick={stopAddon}>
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

        {orders ? (
          <PosOrders
            key={orders.opened}
            info={info}
            live={live}
            view={orders.view}
            focusId={orders.focus}
            unpaid={unpaid}
            onView={(view) => setOrders((current) => current && { ...current, view })}
            onClose={() => {
              setOrders(null);
              ordersButton.current?.focus();
            }}
            onFailure={onFailure}
            onAddItems={startAddon}
            offline={offline}
            onSending={onSending}
          />
        ) : null}

        <section className={styles.menu} aria-labelledby="pos-menu-title" hidden={orders !== null}>
          <div className={multi ? styles.menuHead : undefined}>
            <h2 id="pos-menu-title" className={multi ? undefined : styles.visuallyHidden}>
              {term
                ? `Results for “${search.trim()}”`
                : (categoryName ?? (division === "all" ? "All items" : divisionName(division)))}
            </h2>
            {multi ? (
              <SegmentedControl<DivisionFilter>
                label="Division"
                className={styles.divisions}
                value={division}
                onChange={pickDivision}
                options={[
                  { value: "all", label: "All", icon: <LayoutGrid /> },
                  ...divisions.map((d) => ({
                    value: d as DivisionFilter,
                    label: divisionLabel(d),
                    icon: d === "kitchen" ? <ChefHat /> : <ShoppingBasket />,
                  })),
                ]}
              />
            ) : null}
          </div>
          <div ref={menuRef} className={styles.menuScroll}>
            {shown.length ? (
              <PosMenuGrid items={shown} categories={catalogue.categories} onTap={tap} />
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
                offline={offline}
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
              about={multi && allPickup ? "Pickup" : undefined}
              quietClear
              onClear={() => setConfirmClear(true)}
              footer={
                lines.length ? (
                  <PosSubmit
                    key={sale.id}
                    info={info}
                    lines={lines}
                    details={details}
                    onDetails={changeDetails}
                    onWrong={setWrong}
                    unavailable={blocked}
                    offline={offline}
                    locked={locked}
                    addon={addon}
                    requestKey={sale.key}
                    onNewKey={newRequestKey}
                    onCheckout={paidFirst ? moveToCheckout : null}
                    onSending={onSending}
                    onPlaced={placed}
                    onFailure={onFailure}
                  />
                ) : null
              }
            >
              {cartGroups.map((group) => [
                multi ? (
                  <li key={`head-${group.code}`} className={styles.subhead}>
                    <span>{allPickup ? group.name : `${group.name} · ${group.how}`}</span>
                    <span>{formatCents(group.lines.reduce((sum, l) => sum + lineCents(l), 0))}</span>
                  </li>
                ) : null,
                ...group.lines.map((line) => {
                  const item = itemByOffering.get(line.offeringId);
                  const each = line.unit
                    ? `${formatCents(line.unitCents)} / ${line.unit}`
                    : line.quantity > 1
                      ? `${formatCents(line.unitCents)} each`
                      : undefined;
                  const options = [lineSize(line), ...line.modifierNames].filter(Boolean).join(", ");
                  return (
                    <PhotoCartLine
                      key={line.key}
                      name={line.name}
                      photo={
                        item?.image_url ? (
                          // Storage images are already sized (900px WebP), and the menu has them loaded.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.image_url} alt="" width={104} height={104} />
                        ) : undefined
                      }
                      placeholderIcon={
                        <CategoryIcon
                          name={catalogue.categories.find((c) => item?.category_ids.includes(c.id))?.icon ?? null}
                        />
                      }
                      each={each}
                      options={options || undefined}
                      note={line.note ?? undefined}
                      priceCents={lineCents(line)}
                      quantity={line.quantity}
                      measure={line.unit ? formatWeight(line.quantity, line.unit) : undefined}
                      unavailableReason={unavailable(line)}
                      onQuantityChange={(q) => changeQuantity(line.key, q)}
                      onRemove={() => changeQuantity(line.key, 0)}
                      onEdit={item && !addsDirectly(item) ? () => setTarget({ item, line }) : undefined}
                    />
                  );
                }),
              ])}
            </CartPanel>
          )}
        </div>
      </div>
    );

  // One tree for both sides, so the top bar stays the very same one when the side changes.
  return (
    <CustomerFeedContext value={feed}>
      <PayPlaceContext value={payPlace}>
        <div className={frame.frame} data-side={side} data-paying={paying ? "" : undefined}>
          {top}
          {body}
          <div ref={setPayHost} className={frame.payPlace} />
        </div>
        {dialogs}
      </PayPlaceContext>
    </CustomerFeedContext>
  );
}
