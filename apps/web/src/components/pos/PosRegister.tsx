"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { ChevronsUpDown, ClipboardList, LayoutGrid, Link2, Lock, LogOut, WifiOff } from "lucide-react";
import { Button, ConfirmDialog, Menu, Notice, SegmentedControl, type MenuEntry } from "@makola/ui";
import { CartLine, CartPanel, PosLogo, Rail, RailHeading, RailItem, SearchField } from "@makola/ui/pos";
import {
  addLine,
  cartDivisions,
  formatWeight,
  itemCount,
  lineCents,
  lineFor,
  methodFor,
  NO_DETAILS,
  replaceLine,
  setQuantity,
  sharedSlots,
  type OrderDetails,
  type PosCartLine,
} from "@/lib/pos/cart";
import { newKey } from "@/lib/pos/key";
import {
  activeSale,
  changeActive,
  clearSale,
  firstSale,
  nextCustomer,
  openSale,
  startSale,
  type Sales,
} from "@/lib/pos/sales";
import { lockRegister, touchRegister, type PosFailure } from "@/lib/pos/actions";
import { formatCents } from "@/lib/catalogue/paths";
import { signOutStaff } from "@/lib/auth/staff-actions";
import type { DivisionCode, PosAddon, PosCatalogue, PosOrder, PosRegisterInfo } from "@/lib/pos/types";
import { CategoryIcon } from "@/components/kitchen/CategoryIcon";
import { addsDirectly, menuItems, topCategories, soldOut, variantSellable } from "./catalogue";
import { PosCheckout, type PaidSale } from "./PosCheckout";
import { PosLock } from "./PosLock";
import { PosMenuGrid, type PosTileItem } from "./PosMenuGrid";
import { PosOptionsDialog } from "./PosOptionsDialog";
import { PosOrderDetails, type DetailField } from "./PosOrderDetails";
import { PosOrders, type OrdersView } from "./PosOrders";
import { PosSentCard } from "./PosSentCard";
import { PosSubmit } from "./PosSubmit";
import { SideSwitch } from "./SideSwitch";
import { SIDE_COOKIE, type Side } from "./till-side";
import type { LiveSource } from "./useLive";
import styles from "./register.module.css";

interface Props {
  readonly info: PosRegisterInfo;
  readonly catalogue: { readonly items: readonly PosTileItem[]; readonly categories: PosCatalogue["categories"] };
  readonly live: LiveSource;
  /** From `?division=`: the division the register opens on, when the cashier sells for more than one. */
  readonly initialDivision?: DivisionCode | null;
  /** The side this till was left on. */
  readonly initialSide?: Side;
}

type Panel = "cart" | "sent";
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
export function PosRegister({ info, catalogue, live, initialDivision = null, initialSide = "order" }: Props) {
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
  // The sale on the screen and those waiting (ADR-096). Both sides of the till show the same one.
  const [sales, setSales] = useState<Sales>(() => firstSale(newKey()));
  const sale = activeSale(sales);
  const { lines, details, addon } = sale;
  const newRequestKey = useCallback(
    () => setSales((current) => changeActive(current, (s) => ({ ...s, key: newKey() }))),
    [],
  );
  const setLines = (change: (lines: readonly PosCartLine[]) => readonly PosCartLine[]) =>
    setSales((current) => changeActive(current, (s) => ({ ...s, lines: change(s.lines) })));
  // Checkout takes payment, so only who may record one has it.
  const canCheckout = info.outlets.some((o) => o.can_record_payment);
  const [side, setSide] = useState<Side>(canCheckout ? initialSide : "order");
  const [paid, setPaid] = useState<PaidSale | null>(null);
  const [wrong, setWrong] = useState<readonly DetailField[]>([]);
  const findRef = useRef<HTMLFormElement>(null);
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
  const visibleCategories = useMemo(() => {
    const used = new Set(
      items.filter((i) => division === "all" || i.division_code === division).flatMap((i) => i.category_ids),
    );
    return topCategories(
      catalogue.categories.filter((c) => used.has(c.id) && (division === "all" || c.division_code === division)),
    );
  }, [items, catalogue.categories, division]);

  const term = search.trim().toLowerCase();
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

  /** Enter in the search adds the first match, so a whole order can be typed without the mouse. */
  function addFirstMatch() {
    const first = shown.find((i) => !soldOut(i));
    if (!term || !first) return;
    setSearch("");
    tap(first);
  }

  // ── Order details ─────────────────────────────────────────────────────────
  const changeDetails = useCallback(
    (next: Partial<OrderDetails>) =>
      setSales((current) => changeActive(current, (s) => ({ ...s, details: { ...s.details, ...next } }))),
    [],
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
    setWrong([]);
    // Each till remembers its side; the server reads it, so the page never opens on the other one.
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${SIDE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax${secure}`;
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

  const cartGroups = cartDivisions(lines).map((code) => {
    const outlet = info.outlets.find((o) => o.division_code === code);
    const method = outlet ? methodFor(outlet, details.orderType) : null;
    return {
      code,
      name: divisionName(code),
      how: method === "counter_handover" ? "Handed over now" : "Pickup",
      lines: lines.filter((l) => l.divisionCode === code),
    };
  });

  const terminalLabel = info.terminal?.name ?? (info.location?.terminal_required ? "No till" : "Any device");

  const accountItems: MenuEntry[] = [
    { label: "Lock register", icon: <Lock />, onSelect: lockNow },
    { separator: true },
    { label: "Sign out", icon: <LogOut />, onSelect: () => startTransition(() => signOutStaff()) },
  ];
  const account = (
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
      items={accountItems}
    />
  );
  const status = (
    <span className={styles.status} data-state={offline ? "offline" : "online"} role="status">
      {offline ? "Offline" : "Online"}
    </span>
  );
  // Groceries a walk-in takes along are paid for before they leave (ADR-096).
  const inCartOutlets = info.outlets.filter((o) => inCart.includes(o.division_code));
  const paidFirst =
    inCartOutlets.some((o) => methodFor(o, details.orderType) === "counter_handover") &&
    inCartOutlets.every((o) => o.can_record_payment);

  const dialogs = (
    <>
      <PosOptionsDialog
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
        title="Clear this order?"
        body="The items and the customer's details are removed. Nothing has been sent yet."
        confirmLabel="Clear order"
        cancelLabel="Keep items"
        tone="danger"
        onConfirm={clearCart}
        onCancel={() => setConfirmClear(false)}
      />

      {locked ? <PosLock name={info.staff.name} username={info.staff.username} onUnlocked={onUnlocked} /> : null}
    </>
  );

  if (side === "checkout") {
    return (
      <>
        <PosCheckout
          info={info}
          items={items}
          categories={catalogue.categories}
          live={live}
          sales={sales}
          paid={paid}
          offline={offline}
          locked={locked}
          notice={notice}
          account={accountItems}
          orders={orders}
          sending={sending}
          slots={slots}
          openNow={collected.every((o) => o.open)}
          unavailable={unavailable}
          onNotice={setNotice}
          onOrders={(view, focus) => (view ? openOrders(view, focus) : setOrders(null))}
          onSide={changeSide}
          onAdd={addAtCounter}
          onQuantity={changeQuantity}
          onOptions={(item, line) => setTarget({ item, line })}
          onDetails={changeDetails}
          onNewKey={newRequestKey}
          onSending={onSending}
          onPaid={(sold) => {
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
        {dialogs}
      </>
    );
  }

  return (
    <div className={styles.register}>
      <Rail
        label="Menu categories"
        className={styles.rail}
        header={
          <>
            <div className={styles.railLogo}>
              <PosLogo />
            </div>
            {canCheckout ? <SideSwitch side="order" onChange={changeSide} /> : null}
          </>
        }
        footer={account}
      >
        <RailItem
          icon={<LayoutGrid />}
          label="All"
          pressed={!orders && category === "all"}
          onClick={() => pickCategory("all")}
        />
        {visibleCategories.map((c, index) => [
          // In the all-divisions view, each division's categories sit under its name.
          multi && division === "all" && visibleCategories[index - 1]?.division_code !== c.division_code ? (
            <RailHeading key={`h-${c.division_code}`}>{divisionLabel(c.division_code)}</RailHeading>
          ) : null,
          <RailItem
            key={c.id}
            icon={<CategoryIcon name={c.icon} />}
            label={c.name}
            pressed={!orders && category === c.id}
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
        wrong={lines.length ? wrong : NOTHING_WRONG}
        addon={addon}
        tools={
          <div className={styles.shortcuts}>
            <button
              type="button"
              className={styles.shortcut}
              aria-label="Orders"
              ref={ordersButton}
              aria-pressed={orders !== null}
              onClick={() => (orders ? setOrders(null) : openOrders("mine"))}
            >
              <ClipboardList aria-hidden="true" />
              <span className={styles.shortcutLabel}>Orders</span>
            </button>
          </div>
        }
        status={status}
        onDone={() => {
          // The menu must be back before its search can take the keyboard.
          flushSync(() => setOrders(null));
          findRef.current?.querySelector("input")?.focus();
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
          onView={(view) => setOrders((current) => current && { ...current, view })}
          onClose={() => {
            setOrders(null);
            ordersButton.current?.focus();
          }}
          onFailure={onFailure}
          onAddItems={startAddon}
        />
      ) : null}

      <section className={styles.menu} aria-labelledby="pos-menu-title" hidden={orders !== null}>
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
                  onCheckout={paidFirst ? () => changeSide("checkout") : null}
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

      {dialogs}
    </div>
  );
}
