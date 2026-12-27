"use client";

import {
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Banknote,
  CreditCard,
  Ellipsis,
  Pause,
  Pencil,
  ShoppingBasket,
  Smartphone,
  Split,
  Tag,
  UserRound,
  X,
} from "lucide-react";
import { ConfirmDialog, Menu, Money } from "@makola/ui";
import { formatCents } from "@/lib/catalogue/paths";
import { paymentDetails, paymentLabel } from "@/lib/payments";
import { isScanPace, LONGEST_GAP_MS } from "@/lib/scanner";
import {
  addNote,
  balanceAfter,
  changeDue,
  EMPTY,
  entryCents,
  entryText,
  NOTES,
  percentOf,
  preset,
  settle,
  shareOf,
  takeBack,
  TENDER_METHODS,
  typeKey,
  type Entry,
  type Tender,
  type TenderDetails,
  type TenderMethod,
} from "@/lib/pos/tender";
import { CustomerFeedContext, useCustomerPart } from "./customer-feed";
import { PayPlaceContext } from "./pay-place";
import { TenderAsk, type Question } from "./TenderAsk";
import styles from "./tender.module.css";

export interface TenderRow {
  readonly label: string;
  readonly cents: number | null;
  readonly kind?: string;
}

interface Props {
  readonly open: boolean;
  /** "Sale 1", or "Order 5035 · Ama". */
  readonly about: string;
  readonly rows: readonly TenderRow[];
  /** What to pay; null while the server works it out. */
  readonly totalCents: number | null;
  /** The total is the one before the last change: nothing is taken until it is right. */
  readonly settling?: boolean;
  readonly pending: boolean;
  readonly offline: boolean;
  readonly error: string | null;
  /** Taken already in this window, kept by its owner with the sale. */
  readonly tenders: readonly Tender[];
  readonly onTenders: (next: readonly Tender[]) => void;
  /** What EBT SNAP can pay, or why it cannot; null while it is off, and then it is not shown. */
  readonly ebt: { readonly cents: number } | { readonly why: string } | null;
  /** What EBT SNAP pays now, taken or being typed: it takes tax off the total. */
  readonly onSnap?: (cents: number) => void;
  /** The customer's phone number, if known: a check asks for one. */
  readonly phone?: string | null;
  /** A key was pressed, so an old message can go. */
  readonly onTouch?: () => void;
  readonly onAccept: (tenders: readonly Tender[]) => void;
  /** Back to the sale; nothing was saved. */
  readonly onReturn: () => void;
  /** The rest of the menu, for a sale; an earlier order can only be split. */
  readonly sale?: {
    /** Null for an add-on: its order has the customer. */
    readonly onCustomer: (() => void) | null;
    readonly onDiscount: () => void;
    readonly onHold: (() => void) | null;
  };
}

const ICONS: Record<TenderMethod, ReactNode> = {
  cash: <Banknote />,
  card_present: <CreditCard />,
  ebt_snap: <ShoppingBasket />,
  check: <CheckIcon />,
  direct_pay: <Smartphone />,
};
const FIELD: Record<TenderMethod, string> = {
  cash: "Cash received",
  card_present: "Card",
  ebt_snap: "EBT SNAP",
  check: "Check",
  direct_pay: "Direct pay",
};
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
/** The database takes ten payments at once; the last one must settle the sale. */
const MOST_TENDERS = 9;
/** Keys that came from a scanner, not from a hand. */
const scanning = (keys: { count: number; first: number; last: number }) =>
  isScanPace(keys.count, (keys.last - keys.first) / (keys.count - 1));

/** A cheque with its signature: Lucide has none. */
function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M6 10h5M6 14h3M13 15l1.5-2 1.5 2 1-1h1.5" />
    </svg>
  );
}

/** The rosette of a banknote: circles around a ring, open in the middle for the count. */
const Rosette = () => (
  <svg className={styles.rosette} viewBox="-88 -88 176 176" aria-hidden="true">
    {Array.from({ length: 18 }, (_, n) => (
      <circle key={n} cx="24.5" cy="0" r="62.5" transform={`rotate(${n * 20})`} />
    ))}
  </svg>
);

/**
 * The payment (ADR-109), in place of the page and inside the till: the top bar and the sidebar stay.
 * Cash is tapped in notes or typed, and any payment smaller than the balance is one part of a split.
 * The tenders wait here; nothing is saved before they cover the total, and then all of them at once.
 */
export function TenderWindow(props: Props) {
  return props.open ? <Taking {...props} /> : null;
}

function Taking(props: Props) {
  const { tenders, pending, onReturn, onTenders, sale } = props;
  const { host, claim } = use(PayPlaceContext);
  // Money taken is not forgotten by accident: leaving with some in the list is asked about.
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const leave = (then: () => void) => {
    if (pending) return;
    if (tenders.length) setLeaving(() => then);
    else then();
  };
  // The top bar and the sidebar leave the payment by the same door.
  const goOn = useEffectEvent((then: () => void) =>
    leave(() => {
      onReturn();
      then();
    }),
  );
  useLayoutEffect(() => claim((then) => goOn(then)), [claim]);
  if (!host) return null;
  return createPortal(
    <>
      <Body
        {...props}
        onReturn={() => leave(onReturn)}
        sale={sale && { ...sale, onHold: sale.onHold && (() => leave(sale.onHold!)) }}
      />
      <ConfirmDialog
        open={leaving !== null}
        title="Leave this payment?"
        body={`${tenders.map((t) => `${paymentLabel(t.method)} ${formatCents(t.cents)}`).join(", ")} will not be saved. Give it back first.`}
        confirmLabel="Leave"
        cancelLabel="Stay"
        onCancel={() => setLeaving(null)}
        onConfirm={() => {
          onTenders([]);
          leaving?.();
          setLeaving(null);
        }}
      />
    </>,
    host,
  );
}

function Body({
  about,
  rows,
  totalCents,
  settling = false,
  pending,
  offline,
  error,
  tenders,
  onTenders,
  ebt,
  onSnap,
  phone,
  onTouch,
  onAccept,
  onReturn,
  sale,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const [method, setMethod] = useState<TenderMethod>("cash");
  const [numbers, setNumbers] = useState(false);
  const [entry, setEntry] = useState<Entry>(EMPTY);
  /** What was written down about the check or the direct payment being taken. */
  const [details, setDetails] = useState<TenderDetails>({});
  /** Shares still to pay, this one included; 0 when the sale is not split. */
  const [ways, setWays] = useState(0);
  /** The small window over the payment: a check's number, the app, or how many ways to split. */
  const [asking, setAsking] = useState<Question | null>(null);
  /** EBT SNAP was tapped and cannot pay: the reason shows. */
  const [refused, setRefused] = useState(false);

  const total = totalCents ?? 0;
  const balance = balanceAfter(total, tenders);
  const share = ways > 1 ? shareOf(balance, ways) : balance;
  const cents = entryCents(entry);
  const cash = method === "cash";
  const why =
    ebt && "why" in ebt
      ? ebt.why
      : tenders.some((t) => t.method === "ebt_snap")
        ? "EBT is already in this payment."
        : tenders.length
          ? "Take EBT before the other payments."
          : null;
  const canEbt = ebt && "cents" in ebt ? ebt.cents : 0;

  const problem =
    method === "ebt_snap" && cents > canEbt
      ? `EBT can pay up to ${formatCents(canEbt)}.`
      : !cash && cents > balance
        ? "Only cash gives change."
        : tenders.length >= MOST_TENDERS && cents < balance
          ? "This payment must cover the balance."
          : null;
  // In a split, each person's cash pays their share, and their change is theirs.
  const taken: Tender | null =
    cents > 0 ? { method, cents: cash && ways > 1 ? Math.min(cents, share) : cents, details } : null;
  const all = taken ? [...tenders, taken] : tenders;
  const change = cash && ways > 1 ? Math.max(0, cents - share) : changeDue(total, all);
  const short = taken && !problem && cents < share ? share - cents : 0;
  const ready = !offline && !pending && !settling && totalCents !== null && !problem;
  const canAccept = ready && (cents > 0 || balance === 0);

  const snap = tenders.find((t) => t.method === "ebt_snap")?.cents ?? (method === "ebt_snap" && !problem ? cents : 0);
  const reportSnap = useEffectEvent((amount: number) => onSnap?.(amount));
  useEffect(() => {
    reportSnap(snap);
    return () => reportSnap(0);
  }, [snap]);

  const written = paymentDetails(details, method);
  // The customer sees what was taken of a split, and the code of the app they pay with (ADR-111).
  const feed = use(CustomerFeedContext);
  useEffect(() => feed.next(), [feed]);
  useCustomerPart("paying", {
    taken: tenders.map((t) => ({ label: t.details?.sent_with ?? paymentLabel(t.method), cents: t.cents })),
    app: method === "direct_pay" ? (details.sent_with ?? null) : null,
    cents: problem ? 0 : cents,
  });

  const rest = () => root.current?.focus({ preventScroll: true });
  useEffect(() => {
    rest();
    root.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const press = (next: Entry) => {
    onTouch?.();
    setEntry(next);
  };
  const begin = (next: TenderMethod, owed: number) => {
    onTouch?.();
    setMethod(next);
    setNumbers(next !== "cash");
    setDetails({});
    setRefused(false);
    setEntry(next === "ebt_snap" ? preset(Math.min(canEbt, owed)) : next === "cash" && ways < 2 ? EMPTY : preset(owed));
  };
  const pick = (next: TenderMethod) => {
    if (next === "ebt_snap" && why) {
      setRefused(true);
      return;
    }
    // Tapped again, it asks again and keeps the amount.
    if (next !== method) begin(next, share);
    if (next === "check" || next === "direct_pay") setAsking(next);
  };
  const split = (count: number) => {
    onTouch?.();
    setWays(count);
    setAsking(null);
    setRefused(false);
    setEntry(preset(shareOf(balance, count)));
  };
  const accept = () => {
    if (!canAccept) return;
    if (settle(total, all)) {
      onAccept(all);
      return;
    }
    if (!taken) return;
    onTenders(all);
    // The next person pays the same way until the cashier says otherwise; else the rest is cash.
    const left = balanceAfter(total, all);
    const next = ways > 1 && cents >= share ? ways - 1 : ways;
    setWays(next > 1 ? next : 0);
    setDetails({});
    if (ways > 1) {
      setEntry(preset(shareOf(left, next)));
      // The next person's check or transfer is another one.
      if (method === "check" || method === "direct_pay") setAsking(method);
    } else {
      setMethod("cash");
      setNumbers(false);
      setEntry(EMPTY);
    }
  };

  const exact = () => {
    if (pending || totalCents === null) return;
    press(preset(method === "ebt_snap" ? Math.min(canEbt, share) : share));
  };

  // ── The keyboard: the number keys, Space for the exact amount, Enter to accept ──
  const burst = useRef({ count: 0, first: 0, last: 0, before: EMPTY });
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target instanceof HTMLElement ? event.target : document.body;
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    // An open menu, a question or the lock has the keyboard.
    if (target.closest('[role="menu"], [aria-expanded="true"]') || document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onReturn();
      return;
    }
    const inside = root.current?.contains(target) ?? false;
    const typing = target instanceof HTMLInputElement;
    // The search box in the top bar is its own: typing there leaves the payment.
    if (pending || (typing && !inside)) return;
    const digit = /^[\d.]$/.test(event.key);
    // A scan while the window is open is not an amount, and its Enter accepts nothing.
    const b = burst.current;
    const at = event.timeStamp;
    const quick = at - b.last <= LONGEST_GAP_MS;
    if (digit && !typing) {
      burst.current = quick ? { ...b, count: b.count + 1, last: at } : { count: 1, first: at, last: at, before: entry };
      if (scanning(burst.current)) {
        event.preventDefault();
        setEntry(burst.current.before);
        return;
      }
    }
    if (event.key === "Enter" && quick && scanning(b)) {
      burst.current = { count: 0, first: 0, last: 0, before: EMPTY };
      event.preventDefault();
      return;
    }
    if (typing) {
      if (event.key === "Enter") {
        event.preventDefault();
        accept();
      }
      return;
    }
    // A button reached with Tab works as any other button; a tap leaves the focus here.
    if ((event.key === " " || event.key === "Enter") && target.closest("button, a, input, label")) return;
    if (digit) press(typeKey(entry, event.key as "0"));
    else if (event.key === "Backspace") press(takeBack(entry));
    else if (event.key === "Delete") press(EMPTY);
    else if (event.key === " ") exact();
    else if (event.key === "Enter") accept();
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  /** A tap on a key keeps the keyboard with the window. */
  const onMouseDown = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, label, [role='menu'], [aria-haspopup]")) return;
    event.preventDefault();
    rest();
  };

  const percent = percentOf(entry, balance);
  const shown = `$${entryText(entry)}`;
  const { note } = use(PayPlaceContext);
  const status = offline ? "No connection. Nothing can be saved." : (error ?? note ?? problem ?? "");

  return (
    <>
      <section
        ref={root}
        className={styles.window}
        aria-label="Take payment"
        tabIndex={-1}
        onMouseDown={onMouseDown}
        data-pending={pending ? "" : undefined}
      >
        <div className={styles.stage}>
          <div className={styles.head}>
            <h3>Balance due</h3>
            <p>{about}</p>
            <output className={styles.balance} aria-label="Balance due" data-wait={settling ? "" : undefined}>
              {totalCents === null ? "…" : <Money cents={balance} />}
            </output>
            <Menu
              label="More"
              className={styles.more}
              trigger={
                <>
                  <Ellipsis aria-hidden="true" />
                  More
                </>
              }
              items={[
                {
                  label: "Split",
                  icon: <Split />,
                  disabled: !ready || balance < 200,
                  onSelect: () => {
                    rest();
                    setAsking("split");
                  },
                },
                ...(sale
                  ? [
                      {
                        label: "Customer",
                        icon: <UserRound />,
                        disabled: sale.onCustomer === null,
                        onSelect: () => {
                          rest();
                          sale.onCustomer?.();
                        },
                      },
                      {
                        label: "Discount",
                        icon: <Tag />,
                        onSelect: () => {
                          rest();
                          sale.onDiscount();
                        },
                      },
                      {
                        label: "Hold sale",
                        icon: <Pause />,
                        disabled: sale.onHold === null,
                        onSelect: () => sale.onHold?.(),
                      },
                    ]
                  : []),
              ]}
            />
          </div>

          <div className={styles.work}>
            <section className={styles.types} aria-label="Payment type">
              <div className={styles.typeList}>
                {TENDER_METHODS.filter((m) => m !== "ebt_snap" || ebt !== null).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={styles.type}
                    aria-pressed={method === m}
                    // Greyed, but a tap says why.
                    aria-disabled={(m === "ebt_snap" && why !== null) || undefined}
                    disabled={pending}
                    onClick={() => pick(m)}
                  >
                    {ICONS[m]}
                    {paymentLabel(m)}
                  </button>
                ))}
              </div>
              {refused ? (
                <p className={styles.note} role="status">
                  {why}
                </p>
              ) : null}
              {ways > 1 ? (
                <div className={styles.shares}>
                  <p className={styles.note}>
                    {ways} shares left, <Money cents={share} /> each
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setWays(0);
                      setEntry(cash ? EMPTY : preset(balance));
                    }}
                  >
                    Stop splitting
                  </button>
                </div>
              ) : null}
              {method === "check" || method === "direct_pay" ? (
                <button type="button" className={styles.asked} disabled={pending} onClick={() => setAsking(method)}>
                  <span>
                    {written.length
                      ? written.map((text) => <span key={text}>{text}</span>)
                      : method === "check"
                        ? "Add number"
                        : "Choose the app"}
                  </span>
                  <Pencil aria-hidden="true" />
                </button>
              ) : null}
              {refused ? null : method === "card_present" ? (
                <p className={styles.note}>Charge the card on the machine first.</p>
              ) : method === "ebt_snap" ? (
                <p className={styles.note}>
                  EBT can pay <Money cents={canEbt} />. Charge it on the machine first.
                </p>
              ) : method === "direct_pay" ? (
                <p className={styles.note}>Check that the money has arrived.</p>
              ) : null}
            </section>

            <section className={styles.money} aria-label={numbers ? "Keypad" : "Notes"}>
              {numbers ? (
                <div className={styles.keypad}>
                  {DIGITS.map((key) => (
                    <button key={key} type="button" disabled={pending} onClick={() => press(typeKey(entry, key))}>
                      {key}
                    </button>
                  ))}
                  <button type="button" data-words="" disabled={pending} onClick={() => press(EMPTY)}>
                    Clear
                  </button>
                  <button type="button" disabled={pending} onClick={() => press(typeKey(entry, "0"))}>
                    0
                  </button>
                  <button
                    type="button"
                    aria-label="Point"
                    disabled={pending}
                    onClick={() => press(typeKey(entry, "."))}
                  >
                    .
                  </button>
                  <button
                    type="button"
                    aria-label="Percent of the balance"
                    disabled={pending || !percent}
                    onClick={() => percent && press(percent)}
                  >
                    %
                  </button>
                  <button
                    type="button"
                    aria-label="Delete the last digit"
                    disabled={pending || !cents}
                    onClick={() => press(takeBack(entry))}
                  >
                    –
                  </button>
                  <button type="button" data-words="" disabled={pending || !cash} onClick={() => setNumbers(false)}>
                    Notes
                  </button>
                </div>
              ) : (
                <div className={styles.notes}>
                  {NOTES.map((note) => {
                    const count = entry.notes.filter((n) => n === note).length;
                    const name = `$${note / 100}`;
                    return (
                      <button
                        key={note}
                        type="button"
                        className={styles.bill}
                        data-note={note / 100}
                        aria-label={count ? `${name}, ${count} taken` : name}
                        disabled={pending}
                        onClick={() => press(addNote(entry, note))}
                      >
                        <Rosette />
                        {name}
                        {count ? <b>{count}</b> : null}
                      </button>
                    );
                  })}
                  <div className={styles.noteKeys}>
                    <button
                      type="button"
                      aria-label="Take back the last note"
                      disabled={pending || !cents}
                      onClick={() => press(takeBack(entry))}
                    >
                      –
                    </button>
                    <button type="button" data-words="" onClick={() => setNumbers(true)}>
                      Keypad
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>

        <div className={styles.side}>
          <dl className={styles.sums}>
            {rows.map((row) => (
              <div key={row.label} data-kind={row.kind}>
                <dt>{row.label}</dt>
                <dd>
                  {row.kind === "savings" ? "−" : null}
                  {row.cents === null ? "…" : <Money cents={row.cents} />}
                </dd>
              </div>
            ))}
            <div data-total="">
              <dt>Total</dt>
              <dd data-wait={settling ? "" : undefined}>{totalCents === null ? "…" : <Money cents={totalCents} />}</dd>
            </div>
          </dl>

          <section className={styles.tender} aria-label="Payment">
            <h3>{ways > 1 ? `${FIELD[method]} · 1 of ${ways} shares` : FIELD[method]}</h3>
            <output
              className={styles.field}
              aria-label={FIELD[method]}
              data-empty={cents || entry.text ? undefined : ""}
              data-bad={problem ? "" : undefined}
            >
              {shown}
            </output>
            {/* Its line is always there, so a message moves nothing. */}
            <p className={styles.problem} role="status">
              {status}
            </p>

            <h4 id="tendered">Tendered</h4>
            <ul className={styles.list} aria-labelledby="tendered">
              {all.map((t, index) => (
                <li key={index}>
                  {ICONS[t.method]}
                  <span>
                    {paymentLabel(t.method)}
                    {t.details?.sent_with || t.details?.reference ? (
                      <small>{t.details.sent_with ?? t.details.reference}</small>
                    ) : null}
                  </span>
                  <Money cents={t.cents} />
                  <button
                    type="button"
                    aria-label={`Take out ${paymentLabel(t.method)} ${formatCents(t.cents)}`}
                    disabled={pending}
                    onClick={() => {
                      if (index === tenders.length) {
                        press(EMPTY);
                        return;
                      }
                      onTouch?.();
                      onTenders(tenders.filter((_, i) => i !== index));
                    }}
                  >
                    <X aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>

            <p className={styles.change} role="status" data-tone={short ? "short" : change ? "good" : undefined}>
              <span>{short ? "Still due" : "Change due"}</span>
              <Money cents={short || change} />
            </p>

            <div className={styles.actions}>
              <button
                type="button"
                aria-label="Exact"
                aria-keyshortcuts="Space"
                disabled={pending || totalCents === null}
                onClick={exact}
              >
                Exact
              </button>
              <button type="button" disabled={pending} onClick={onReturn}>
                Return
              </button>
              <button type="button" data-main="" disabled={!canAccept} onClick={accept}>
                {pending ? "Saving…" : "Accept"}
                {cents && !pending ? <Money cents={cents} /> : null}
              </button>
            </div>
          </section>
        </div>
      </section>
      <TenderAsk
        question={asking}
        details={details}
        phone={phone ?? ""}
        ways={ways}
        onApp={(app) => setDetails((current) => ({ ...current, sent_with: app }))}
        onDetails={(answer) => {
          setDetails(answer);
          setAsking(null);
        }}
        onWays={split}
        onClose={() => setAsking(null)}
      />
    </>
  );
}
