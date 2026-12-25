"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import {
  CookingPot,
  CupSoda,
  Drumstick,
  Inbox,
  LayoutGrid,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Chip,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  PasswordInput,
  Menu,
  Money,
  Notice,
  OptionGroup,
  OptionTile,
  Panel,
  QuantityStepper,
  SegmentedControl,
  Select,
  Spinner,
  Switch,
  Table,
  Textarea,
  ToastProvider,
  useToast,
} from "@makola/ui";
import {
  ActionButton,
  CartLine,
  CartPanel,
  PosLogo,
  ProductTile,
  Rail,
  RailHeading,
  RailItem,
  RailUser,
  SearchField,
  TopBar,
  TotalsBox,
} from "@makola/ui/pos";
import styles from "./gallery.module.css";

type ThemeId = "admin" | "storefront" | "pos" | "pos-dark";

const THEMES: ReadonlyArray<{ id: ThemeId; title: string; className: string; dark?: boolean; note: string }> = [
  { id: "admin", title: "Makola Admin", className: "theme-admin", note: "Back office on admin. (UI_UX §4)" },
  {
    id: "storefront",
    title: "Makola Storefront",
    className: "theme-storefront",
    note: "Kitchen customer site on kitchen. (UI_UX §5)",
  },
  { id: "pos", title: "Makola Flat POS · Light", className: "theme-pos", note: "Register on pos. (UI_UX §3.1)" },
  {
    id: "pos-dark",
    title: "Makola Flat POS · Dark",
    className: "theme-pos",
    dark: true,
    note: "Restaurant-wide option and KDS default (UI_UX §3.2)",
  },
];

export function Gallery() {
  return (
    <main className={`theme-admin ${styles.page}`}>
      <header className={styles.intro}>
        <h1 className={styles.h1}>Component gallery</h1>
        <p className={styles.lead}>
          Every primitive in each design language (UI_UX §6). Development and staging only. Demo content, no data.
        </p>
        <nav aria-label="Themes" className={styles.toc}>
          {THEMES.map((theme) => (
            <a key={theme.id} href={`#${theme.id}`} className={styles.tocLink}>
              {theme.title}
            </a>
          ))}
        </nav>
      </header>
      {THEMES.map((theme) => (
        <ThemeSection key={theme.id} {...theme} />
      ))}
    </main>
  );
}

function ThemeSection({ id, title, className, dark, note }: (typeof THEMES)[number]) {
  const isPos = id === "pos" || id === "pos-dark";
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-theme={dark ? "dark" : undefined}
      className={`${className} ${styles.theme}`}
    >
      <ToastProvider>
        <h2 id={`${id}-title`} className={styles.h2}>
          {title}
        </h2>
        <p className={styles.note}>{note}</p>
        <Primitives themeId={id} />
        {isPos ? <PosRegister /> : null}
      </ToastProvider>
    </section>
  );
}

function Demo({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={styles.demo}>
      <h3 id={id} className={styles.h3}>
        {title}
      </h3>
      <div className={styles.row}>{children}</div>
    </section>
  );
}

function Primitives({ themeId }: { themeId: ThemeId }) {
  const toast = useToast();
  const [name, setName] = useState("Jollof Rice");
  const [notes, setNotes] = useState("");
  const [protein, setProtein] = useState("chicken");
  const [extras, setExtras] = useState<string[]>(["plantain"]);
  const [online, setOnline] = useState(true);
  const [mode, setMode] = useState<"delivery" | "pickup">("pickup");
  const [chip, setChip] = useState("all");
  const [quantity, setQuantity] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastAction, setLastAction] = useState("None yet");
  const proteinName = `protein-${themeId}`;

  return (
    <div className={styles.grid}>
      <Demo title="Buttons">
        <Button>Default</Button>
        <Button variant="primary">Primary</Button>
        <Button variant="action">Place Order</Button>
        <Button variant="danger">Remove</Button>
        <Button variant="danger-solid">Delete product</Button>
        <Button variant="ghost">Ghost</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button disabled>Disabled</Button>
        <Button variant="primary" pending pendingLabel="Saving…">
          Save
        </Button>
        <Button icon={<Plus />}>Add item</Button>
        <IconButton label="Edit Jollof Rice" icon={<Pencil />} />
        <IconButton label="Close" icon={<X />} variant="default" size="sm" />
      </Demo>

      <Demo title="Fields">
        <div className={styles.stack}>
          <Field label="Product name" required>
            <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
          </Field>
          <Field label="Price" hint="Division price before tax.">
            <Input prefix="$" inputMode="decimal" defaultValue="12.99" />
          </Field>
          <Field label="Search" optional>
            <Input leadingIcon={<Search />} placeholder="Search dishes…" />
          </Field>
          <Field label="Email" error="Enter an email address, like ama@example.com.">
            <Input type="email" defaultValue="ama@" />
          </Field>
          <Field label="Password">
            <PasswordInput defaultValue="example" autoComplete="off" />
          </Field>
          <Field label="Special instructions" optional>
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={240}
              placeholder="Add a note for the kitchen..."
            />
          </Field>
          <Field label="Fulfillment">
            <Select defaultValue="pickup">
              <option value="pickup">Pickup</option>
              <option value="delivery">Delivery</option>
              <option value="counter_handover">Counter handover</option>
            </Select>
          </Field>
        </div>
      </Demo>

      <Demo title="Choices">
        <div className={styles.stack}>
          <OptionGroup legend="Protein" note="Required · Choose 1" noteTone={protein ? "good" : "bad"}>
            {[
              { value: "chicken", label: "Chicken", aside: "Included" },
              { value: "beef", label: "Beef", aside: "+$1.00" },
              { value: "fish", label: "Fish", aside: "+$2.00" },
              { value: "goat", label: "Goat", aside: "Sold out", disabled: true },
            ].map((option) => (
              <OptionTile
                key={option.value}
                type="radio"
                name={proteinName}
                value={option.value}
                label={option.label}
                aside={option.aside}
                disabled={option.disabled}
                checked={protein === option.value}
                onChange={() => setProtein(option.value)}
              />
            ))}
          </OptionGroup>
          <OptionGroup legend="Extras" note="Optional · Up to 2">
            {[
              { value: "plantain", label: "Fried plantain", aside: "+$2.50" },
              { value: "egg", label: "Boiled egg", aside: "+$1.00" },
            ].map((option) => (
              <OptionTile
                key={option.value}
                type="checkbox"
                value={option.value}
                label={option.label}
                aside={option.aside}
                checked={extras.includes(option.value)}
                onChange={(event) =>
                  setExtras((current) =>
                    event.target.checked ? [...current, option.value] : current.filter((v) => v !== option.value),
                  )
                }
              />
            ))}
          </OptionGroup>
          <Switch
            label="Online ordering"
            hint="Customers can order from the Kitchen site."
            checked={online}
            onChange={(event) => setOnline(event.target.checked)}
          />
          <SegmentedControl
            label="Order type"
            value={mode}
            onChange={setMode}
            options={[
              { value: "delivery", label: "Delivery", icon: <Truck /> },
              { value: "pickup", label: "Pickup", icon: <ShoppingBag /> },
            ]}
          />
          <div className={styles.row} role="group" aria-label="Filter by category">
            {[
              { value: "all", label: "All Items", count: 24 },
              { value: "rice", label: "Rice Dishes", count: 6 },
              { value: "drinks", label: "Drinks", count: 9 },
            ].map((option) => (
              <Chip
                key={option.value}
                pressed={chip === option.value}
                count={option.count}
                onClick={() => setChip(option.value)}
              >
                {option.label}
              </Chip>
            ))}
          </div>
        </div>
      </Demo>

      <Demo title="Overlays">
        <Button onClick={() => setDialogOpen(true)}>Edit item</Button>
        <Button variant="danger" onClick={() => setConfirmOpen(true)}>
          Clear order
        </Button>
        <Menu
          label="More actions for Jollof Rice"
          iconOnly
          trigger={<MoreVertical />}
          items={[
            { label: "Rename", icon: <Pencil />, onSelect: () => setLastAction("Rename") },
            { label: "Duplicate", icon: <Plus />, onSelect: () => setLastAction("Duplicate") },
            { separator: true },
            { label: "Delete", icon: <Trash2 />, tone: "danger", onSelect: () => setLastAction("Delete") },
          ]}
        />
        <p className={styles.muted}>Last menu action: {lastAction}</p>
        <Dialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          title="Edit item"
          description="Changes apply to this division only."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => setDialogOpen(false)}>
                Save
              </Button>
            </>
          }
        >
          <Field label="Display name">
            <Input defaultValue="Jollof Rice" />
          </Field>
        </Dialog>
        <ConfirmDialog
          open={confirmOpen}
          title="Clear this order?"
          body="All 3 items will be removed from the cart. This cannot be undone."
          confirmLabel="Clear order"
          cancelLabel="Keep order"
          onConfirm={() => {
            setConfirmOpen(false);
            setLastAction("Cleared");
          }}
          onCancel={() => setConfirmOpen(false)}
        />
      </Demo>

      <Demo title="Feedback">
        <div className={styles.stack}>
          <Notice tone="info">Prices shown include the division&apos;s current offers.</Notice>
          <Notice tone="good">Saved. The menu updates within a minute.</Notice>
          <Notice tone="warn" title="Prices changed">
            Tell the customer the new total before sending.
          </Notice>
          <Notice tone="bad">No connection. You can keep building the order.</Notice>
          <div className={styles.row}>
            <Button onClick={() => toast("Added Jollof Rice to the order")}>Show toast</Button>
            <Spinner label="Loading orders" />
          </div>
          <EmptyState icon={<Inbox />} title="No orders yet" action={<Button size="sm">Refresh</Button>}>
            New orders appear here as soon as they are placed.
          </EmptyState>
        </div>
      </Demo>

      <Demo title="Display">
        <div className={styles.stack}>
          <div className={styles.row}>
            <Badge tone="accent">New</Badge>
            <Badge tone="info">In progress</Badge>
            <Badge tone="good">Completed</Badge>
            <Badge tone="warn">Awaiting payment</Badge>
            <Badge tone="bad">Cancelled</Badge>
            <Badge>Hidden</Badge>
          </div>
          <p className={styles.row}>
            <Money cents={1299} /> <Money cents={450} from /> <Money cents={1499} struck />
          </p>
          <QuantityStepper value={quantity} onChange={setQuantity} label="Quantity of Jollof Rice" />
          <Panel title="Recent orders" description="Today, Kitchen" flush>
            <Table caption="Recent orders" captionHidden>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Status</th>
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>1042-K</td>
                  <td>
                    <Badge tone="info">Preparing</Badge>
                  </td>
                  <td>
                    <Money cents={2948} />
                  </td>
                </tr>
                <tr>
                  <td>1043-K</td>
                  <td>
                    <Badge tone="good">Ready</Badge>
                  </td>
                  <td>
                    <Money cents={1299} />
                  </td>
                </tr>
              </tbody>
            </Table>
          </Panel>
        </div>
      </Demo>
    </div>
  );
}

interface DemoLine {
  id: string;
  name: string;
  division: string;
  options?: string;
  note?: string;
  priceCents: number;
  quantity: number;
}

const DEMO_ITEMS = [
  { id: "jollof", name: "Jollof Rice", division: "Kitchen", priceCents: 1299, icon: <CookingPot />, popular: true },
  { id: "water-k", name: "Bottled Water", division: "Kitchen", priceCents: 150, icon: <CupSoda /> },
  { id: "water-s", name: "Bottled Water", division: "Store", priceCents: 100, icon: <CupSoda /> },
  { id: "chicken", name: "Grilled Chicken", division: "Kitchen", priceCents: 1599, icon: <Drumstick />, soldOut: true },
] as const;

/** A miniature register (UI_UX §3.3) wired to demo state only. */
function PosRegister() {
  const toast = useToast();
  const [filter, setFilter] = useState<"all" | "kitchen" | "store">("all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<DemoLine[]>([
    { id: "jollof", name: "Jollof Rice", division: "Kitchen", options: "Beef", priceCents: 1399, quantity: 1 },
  ]);
  const [confirmClear, setConfirmClear] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const visible = DEMO_ITEMS.filter(
    (item) =>
      (filter === "all" || item.division.toLowerCase() === filter) &&
      item.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  // Demo arithmetic only: real totals always come from api.quote_cart (ADR-005).
  const subtotal = lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  function add(item: (typeof DEMO_ITEMS)[number]) {
    setLines((current) => {
      const existing = current.find((line) => line.id === item.id);
      if (existing)
        return current.map((line) => (line.id === item.id ? { ...line, quantity: line.quantity + 1 } : line));
      return [
        ...current,
        { id: item.id, name: item.name, division: item.division, priceCents: item.priceCents, quantity: 1 },
      ];
    });
    toast(`Added ${item.name} (${item.division})`);
  }

  return (
    <div ref={ref} className={styles.register}>
      <h3 className={styles.h3}>Register shell</h3>
      <div className={styles.registerGrid}>
        <Rail
          label="Menu categories"
          header={
            <>
              <PosLogo />
              <div className={styles.railFilter}>
                <SegmentedControl
                  label="Division"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: "all", label: "All" },
                    { value: "kitchen", label: "Kitchen" },
                    { value: "store", label: "Store" },
                  ]}
                />
              </div>
            </>
          }
          footer={<RailUser name="Kofi Mensah" role="Cashier" />}
        >
          <RailItem
            icon={<LayoutGrid />}
            label="All Items"
            pressed={category === "all"}
            onClick={() => setCategory("all")}
          />
          <RailHeading>Kitchen</RailHeading>
          <RailItem
            icon={<CookingPot />}
            label="Rice Dishes"
            pressed={category === "rice"}
            onClick={() => setCategory("rice")}
          />
          <RailItem
            icon={<CupSoda />}
            label="Drinks"
            pressed={category === "drinks"}
            onClick={() => setCategory("drinks")}
          />
        </Rail>
        <div className={styles.registerMain}>
          <TopBar>
            <SearchField label="Search dishes" placeholder="Search dishes…" value={query} onChange={setQuery} />
            <span className={styles.muted}>
              Cashier: <strong>Kofi</strong>
            </span>
          </TopBar>
          <div className={styles.menuPanel}>
            <div className={styles.tiles}>
              {visible.map((item) => (
                <ProductTile
                  key={item.id}
                  name={item.name}
                  priceCents={item.priceCents}
                  placeholderIcon={item.icon}
                  popular={"popular" in item && item.popular}
                  soldOut={"soldOut" in item && item.soldOut}
                  division={filter === "all" ? item.division : undefined}
                  onSelect={() => add(item)}
                />
              ))}
            </div>
          </div>
        </div>
        <CartPanel
          count={count}
          onClear={() => setConfirmClear(true)}
          className={styles.registerCart}
          footer={
            <>
              <TotalsBox
                rows={[
                  { label: "Subtotal", cents: subtotal },
                  { label: "Savings", cents: 0, kind: "savings" },
                ]}
              />
              <ActionButton label="Checkout" totalCents={subtotal} disabled={count === 0} />
            </>
          }
        >
          {lines.map((line) => (
            <CartLine
              key={line.id}
              name={line.name}
              division={line.division}
              options={line.options}
              note={line.note}
              priceCents={line.priceCents * line.quantity}
              quantity={line.quantity}
              onQuantityChange={(quantity) =>
                setLines((current) => current.map((l) => (l.id === line.id ? { ...l, quantity } : l)))
              }
              onRemove={() => setLines((current) => current.filter((l) => l.id !== line.id))}
            />
          ))}
        </CartPanel>
      </div>
      <ConfirmDialog
        open={confirmClear}
        title="Clear this order?"
        body="Every item will be removed from the cart."
        confirmLabel="Clear Order"
        cancelLabel="Keep Order"
        onConfirm={() => {
          setLines([]);
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
