import { useId, type ReactNode } from "react";
import { ChevronUp, Flame, Search, ShoppingCart, Trash2, X } from "lucide-react";
import { Badge } from "../components/Display";
import { Money, QuantityStepper } from "../components/Display";
import { Button, IconButton } from "../components/Button";
import { cx } from "../lib/cx";
import styles from "./pos.module.css";

/* Makola Flat POS shell components (UI_UX §3.3–3.4, §3.7). They need the
   `.theme-pos` tokens on an ancestor. */

export function PosLogo({ sublabel = "POS" }: { sublabel?: string }) {
  return (
    <div className={styles.logo}>
      <span className={styles.wordmark}>
        Makola
        <Flame className={styles.flame} aria-hidden="true" />
      </span>{" "}
      <span className={styles.sublabel}>{sublabel}</span>
    </div>
  );
}

export interface RailProps {
  /** Accessible name of the navigation, e.g. "Menu categories". */
  label: string;
  /** Above the list: the logo and the division filter. */
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Rail({ label, header, footer, children, className }: RailProps) {
  return (
    <nav aria-label={label} className={cx(styles.rail, className)}>
      {header ? <div className={styles.railHeader}>{header}</div> : null}
      <ul className={styles.railList}>{children}</ul>
      {footer ? <div className={styles.railFooter}>{footer}</div> : null}
    </nav>
  );
}

export interface RailItemProps {
  icon: ReactNode;
  label: string;
  /** The selected category: a slate fill, announced with aria-pressed. */
  pressed?: boolean;
  onClick?: () => void;
}

export function RailItem({ icon, label, pressed = false, onClick }: RailItemProps) {
  return (
    <li>
      <button type="button" aria-pressed={pressed} onClick={onClick} className={styles.railItem}>
        <span className={styles.railIcon} aria-hidden="true">
          {icon}
        </span>
        <span className={styles.railLabel}>{label}</span>
      </button>
    </li>
  );
}

export function RailHeading({ children }: { children: ReactNode }) {
  return (
    <li className={styles.railHeading} aria-hidden="true">
      {children}
    </li>
  );
}

export interface RailUserProps {
  name: string;
  role: string;
  onClick?: () => void;
}

export function RailUser({ name, role, onClick }: RailUserProps) {
  const initials = name
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const body = (
    <>
      <span className={styles.avatar} aria-hidden="true">
        {initials}
      </span>
      <span className={styles.userText}>
        <span className={styles.userName}>{name}</span>
        <span className={styles.userRole}>{role}</span>
      </span>
    </>
  );
  // Only a user block that opens the account menu is a control (UI_UX §3.3).
  if (!onClick) return <div className={styles.user}>{body}</div>;
  return (
    <button type="button" className={styles.user} onClick={onClick} aria-haspopup="menu">
      {body}
      <ChevronUp className={styles.userChevron} aria-hidden="true" />
    </button>
  );
}

export function TopBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx(styles.topBar, className)}>{children}</div>;
}

export interface SearchFieldProps {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}

export function SearchField({ label, placeholder, value, onChange }: SearchFieldProps) {
  return (
    <div role="search" className={styles.search}>
      <Search className={styles.searchIcon} aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={styles.searchInput}
      />
      {value ? <IconButton label="Clear search" icon={<X />} onClick={() => onChange("")} /> : null}
    </div>
  );
}

export interface ProductTileProps {
  name: string;
  priceCents: number;
  compareAtCents?: number;
  fromPrice?: boolean;
  /** A photo element (next/image in apps), or nothing for the category icon. */
  photo?: ReactNode;
  placeholderIcon?: ReactNode;
  popular?: boolean;
  soldOut?: boolean;
  /** Division badge when the register shows every division (ADR-023). */
  division?: string;
  /** The offer on this dish, e.g. "Grill night" (ADR-079): a green badge on the photo. */
  offer?: string;
  /** A quiet line under the name: the pack, e.g. "5 lb bag". */
  detail?: string;
  /** After the price of something sold by weight: "lb". */
  unit?: string;
  /** A neutral badge on the photo, e.g. "Only 3 left". */
  note?: string;
  onSelect?: () => void;
}

export function ProductTile({
  name,
  priceCents,
  compareAtCents,
  fromPrice = false,
  photo,
  placeholderIcon,
  popular = false,
  soldOut = false,
  division,
  offer,
  detail,
  unit,
  note,
  onSelect,
}: ProductTileProps) {
  return (
    <button
      type="button"
      className={styles.tile}
      aria-disabled={soldOut || undefined}
      onClick={soldOut ? undefined : onSelect}
    >
      <span className={styles.photo}>
        {photo ?? (
          <span className={styles.photoIcon} aria-hidden="true">
            {placeholderIcon}
          </span>
        )}
        {popular ? <span className={cx(styles.tileBadge, styles.popular)}>Popular</span> : null}
        {soldOut ? <span className={cx(styles.tileBadge, styles.soldOut)}>Sold out</span> : null}
        {division ? <span className={cx(styles.tileBadge, styles.division)}>{division}</span> : null}
        {offer && !soldOut && !division ? (
          <span className={cx(styles.tileBadge, styles.offer)} title={offer}>
            {offer}
          </span>
        ) : null}
        {note && !soldOut ? (
          <span className={cx(styles.tileBadge, styles.note)} data-above={offer ? "" : undefined}>
            {note}
          </span>
        ) : null}
      </span>
      <span className={styles.band}>
        <span className={styles.tileName}>{name}</span>
        {detail ? <span className={styles.tileDetail}>{detail}</span> : null}
        <span className={styles.tilePrice}>
          <Money cents={priceCents} from={fromPrice} />
          {unit ? <span className={styles.tileUnit}>/ {unit}</span> : null}
          {compareAtCents ? <Money cents={compareAtCents} struck /> : null}
        </span>
      </span>
    </button>
  );
}

export interface CartPanelProps {
  count: number;
  onClear?: () => void;
  /** Cart lines (CartLine) or an empty state. */
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Defaults to "Order Cart (count)"; checkout shows "Your Order". */
  title?: ReactNode;
  /** Quietly after the title: how the order leaves, e.g. "Pickup". */
  about?: string;
  /** Clear without its red outline, so Submit is the only red in the panel. */
  quietClear?: boolean;
  /** What to do when it is empty. */
  empty?: string;
}

export function CartPanel({
  count,
  onClear,
  children,
  footer,
  className,
  title,
  about,
  quietClear = false,
  empty = "Tap a dish to start the order.",
}: CartPanelProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cx(styles.cart, className)}>
      <header className={styles.cartHead}>
        <h2 id={titleId} className={styles.cartTitle}>
          {title ?? `Order Cart (${count})`}
        </h2>
        {about && count > 0 ? <span className={styles.cartAbout}>{about}</span> : null}
        {onClear && count > 0 ? (
          <Button size="sm" variant={quietClear ? "ghost" : "danger"} onClick={onClear} className={styles.cartClear}>
            Clear
          </Button>
        ) : null}
      </header>
      <div className={styles.cartBody}>
        {count > 0 ? (
          <ul className={styles.lines}>{children}</ul>
        ) : (
          <div className={styles.cartEmpty}>
            <ShoppingCart aria-hidden="true" />
            <p>{empty}</p>
          </div>
        )}
      </div>
      {footer ? <div className={styles.cartFoot}>{footer}</div> : null}
    </section>
  );
}

export interface CartLineProps {
  name: string;
  options?: string;
  note?: string;
  division?: string;
  priceCents: number;
  compareAtCents?: number;
  quantity: number;
  /** Without the two handlers the line is read-only (checkout): "2×" instead of the stepper. */
  onQuantityChange?: (quantity: number) => void;
  onRemove?: () => void;
  onEdit?: () => void;
  /** Sold by weight: "1.35 lb" where the stepper goes; tapping it edits the weight. */
  measure?: string;
  /** Struck through with the reason, e.g. "Sold out". */
  unavailableReason?: string;
}

export function CartLine({
  name,
  options,
  note,
  division,
  priceCents,
  compareAtCents,
  quantity,
  onQuantityChange,
  onRemove,
  onEdit,
  measure,
  unavailableReason,
}: CartLineProps) {
  return (
    <li className={cx(styles.line, unavailableReason && styles.unavailable, !onRemove && styles.lineFixed)}>
      {onRemove ? null : <span className={styles.lineQty}>{measure ?? `${quantity}×`}</span>}
      <div className={styles.lineMain}>
        <span className={styles.lineNameRow}>
          {onEdit ? (
            <button type="button" className={styles.lineName} onClick={onEdit}>
              {name}
            </button>
          ) : (
            <span className={styles.lineName}>{name}</span>
          )}
          {division ? <Badge tone="neutral">{division}</Badge> : null}
        </span>
        {options ? <span className={styles.lineMeta}>{options}</span> : null}
        {note ? <span className={styles.lineNote}>“{note}”</span> : null}
        {unavailableReason ? <span className={styles.lineReason}>{unavailableReason}</span> : null}
      </div>
      <span className={styles.linePrice}>
        <Money cents={priceCents} />
        {compareAtCents ? <Money cents={compareAtCents} struck /> : null}
      </span>
      {measure && onRemove ? (
        <button
          type="button"
          className={styles.lineMeasure}
          aria-label={`Weight of ${name}, ${measure}`}
          onClick={onEdit}
        >
          {measure}
        </button>
      ) : onQuantityChange ? (
        <QuantityStepper value={quantity} onChange={onQuantityChange} label={`Quantity of ${name}`} />
      ) : null}
      {onRemove ? (
        <IconButton label={`Remove ${name}`} icon={<Trash2 />} size="sm" onClick={onRemove} className={styles.trash} />
      ) : null}
    </li>
  );
}

export interface PhotoCartLineProps {
  name: string;
  /** A photo element, or nothing for the category icon. */
  photo?: ReactNode;
  placeholderIcon?: ReactNode;
  options?: string;
  note?: string;
  priceCents: number;
  /** Under the price: what one costs, e.g. "$10.99 each" or "$8.99 / lb". */
  each?: string;
  quantity: number;
  onQuantityChange: (quantity: number) => void;
  onRemove: () => void;
  onEdit?: () => void;
  /** Sold by weight: "1.35 lb" where the stepper goes; tapping it edits the weight. */
  measure?: string;
  /** Struck through with the reason, e.g. "Sold out". */
  unavailableReason?: string;
}

/**
 * A till cart line with the item's photo (UI_UX §3.4). The name has the whole width beside the
 * photo, so a long one rarely wraps, and never pushes the price or the quantity out of line.
 */
export function PhotoCartLine({
  name,
  photo,
  placeholderIcon,
  options,
  note,
  priceCents,
  each,
  quantity,
  onQuantityChange,
  onRemove,
  onEdit,
  measure,
  unavailableReason,
}: PhotoCartLineProps) {
  return (
    <li className={cx(styles.photoLine, unavailableReason && styles.unavailable)}>
      <span className={styles.linePhoto} aria-hidden="true">
        {photo ?? placeholderIcon}
      </span>
      <div className={styles.lineMain}>
        {onEdit ? (
          <button type="button" className={styles.lineName} onClick={onEdit}>
            {name}
          </button>
        ) : (
          <span className={styles.lineName}>{name}</span>
        )}
        {options ? <span className={styles.lineMeta}>{options}</span> : null}
        {note ? <span className={styles.lineNote}>“{note}”</span> : null}
        {unavailableReason ? <span className={styles.lineReason}>{unavailableReason}</span> : null}
        <div className={styles.lineFoot}>
          <span className={styles.lineSum}>
            <Money cents={priceCents} className={styles.linePrice} />
            {each ? <span className={styles.lineEach}>{each}</span> : null}
          </span>
          {measure ? (
            <div className={styles.lineWeigh}>
              <button type="button" aria-label={`Remove ${name}`} onClick={onRemove}>
                <Trash2 aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Weight of ${name}, ${measure}`} onClick={onEdit}>
                {measure}
              </button>
            </div>
          ) : (
            <QuantityStepper
              size="md"
              value={quantity}
              onChange={onQuantityChange}
              onRemove={onRemove}
              removeLabel={`Remove ${name}`}
              label={`Quantity of ${name}`}
            />
          )}
        </div>
      </div>
    </li>
  );
}

export interface TotalsRow {
  label: string;
  cents: number;
  /** "savings" shows the amount in a green chip. */
  kind?: "savings" | "total";
}

/** `plain` leaves out the grey box, for a foot that has to stay small. */
export function TotalsBox({ rows, plain = false }: { rows: ReadonlyArray<TotalsRow>; plain?: boolean }) {
  return (
    <dl className={cx(styles.totals, plain && styles.totalsPlain)}>
      {rows.map((row) => (
        <div key={row.label} className={cx(styles.totalsRow, row.kind === "total" && styles.totalsTotal)}>
          <dt>{row.label}</dt>
          <dd>
            {row.kind === "savings" ? (
              <span className={styles.savings}>
                −<Money cents={row.cents} />
              </span>
            ) : (
              <Money cents={row.cents} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export interface ActionButtonProps {
  label: string;
  totalCents?: number;
  pending?: boolean;
  pendingLabel?: string;
  disabled?: boolean;
  onClick?: () => void;
  /** The label on the left and the total on the right, not both in the middle. */
  spread?: boolean;
  /** "submit" with `form` submits a form elsewhere on the page (checkout). */
  type?: "button" | "submit";
  form?: string;
}

/** The POS's one red forward action (Submit), 62px tall (UI_UX §3.4). */
export function ActionButton({
  label,
  totalCents,
  pending,
  pendingLabel,
  disabled,
  onClick,
  spread = false,
  type = "button",
  form,
}: ActionButtonProps) {
  const total = totalCents !== undefined && !pending;
  return (
    <Button
      type={type}
      form={form}
      variant="action"
      fullWidth
      className={cx(styles.actionButton, spread && total && styles.actionSpread)}
      pending={pending}
      disabled={disabled}
      onClick={onClick}
    >
      <span>{pending && pendingLabel ? pendingLabel : label}</span>
      {total ? <Money cents={totalCents} className={styles.actionTotal} /> : null}
    </Button>
  );
}
