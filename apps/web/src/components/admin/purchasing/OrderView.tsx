"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Copy, MoreHorizontal, PackagePlus, Pencil, Printer } from "lucide-react";
import { Badge, Button, ConfirmDialog, Dialog, Field, Input, Menu, Money, Panel, type MenuEntry } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { openDelivery } from "@/lib/admin/delivery-actions";
import { endOrder, markOrdered } from "@/lib/admin/purchase-order-actions";
import {
  costDiffers,
  costText,
  dayText,
  leftOf,
  lineCents,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  orderAsText,
  orderCents,
  type ExpectedOrder,
  type OrderItem,
  type OrderSender,
  type PurchaseOrder,
} from "@/lib/admin/purchase-orders";
import { formatQuantity, type StockLevels } from "@/lib/admin/stock";
import type { SupplierChoice } from "@/lib/admin/suppliers";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { PageHeader } from "../PageHeader";
import { ReceivePanel } from "../stock/ReceivePanel";
import { DeliveryPanel, deliveryOpened } from "../suppliers/DeliveryPanel";
import { usePreload } from "../usePreload";
import supplierStyles from "../suppliers/suppliers.module.css";
import { OrderPanel } from "./OrderPanel";
import { PrintedOrder } from "./PrintedOrder";
import styles from "./orders.module.css";

type Doing = "edit" | "receive" | "cancel" | "close" | { delivery: string } | null;

/** Copies text; pages without https have only the older way. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  }
}

/**
 * One purchase order (ADR-115): what was asked, what came and what is still to come. It is
 * printed or copied for the supplier, marked as ordered, and received from here or from Stock.
 */
export function OrderView({
  order,
  expected,
  levels,
  suppliers,
  sender,
  timeZone,
  today,
}: {
  order: PurchaseOrder;
  /** The outlet's orders still waited for, for Receive items. */
  expected: readonly ExpectedOrder[];
  /** The outlet's items, for those who change or receive the order. */
  levels: StockLevels | null;
  suppliers: readonly SupplierChoice[];
  sender: OrderSender;
  timeZone: string;
  today: string;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [doing, setDoing] = useState<Doing>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const { status, number, supplier, lines, others, canOrder, seesCosts } = order;
  // A delivery starts loading when the pointer rests on it, so its panel usually opens filled.
  const preload = usePreload(openDelivery, deliveryOpened, order);
  const draft = status === "draft";
  const waiting = status === "ordered" || status === "part";
  // Before anything can have come there is nothing to compare.
  const came = !draft && status !== "cancelled" && status !== "ordered";
  const stock = levels ? [{ division: order.division, levels }] : [];
  const answer = expected.find((o) => o.id === order.id);
  const mayReceive = waiting && order.canReceive && levels?.canReceive && answer;
  const total = orderCents(lines);
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });

  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const run = (send: () => ReturnType<typeof endOrder>, message: string) =>
    start(async () => {
      const result = await send();
      if (!result.ok) {
        if (result.field === "reason") return setProblem(result.error);
        setDoing(null);
        return flash(result.error, "bad");
      }
      setDoing(null);
      // A draft that was thrown away is listed nowhere.
      if (draft && doing === "cancel") return router.push("/purchase-orders");
      router.refresh();
      flash(message, "good");
    });
  const print = () => {
    // The name a browser gives the PDF.
    const was = document.title;
    document.title = `${number} ${supplier.name}`;
    window.print();
    document.title = was;
  };

  const more: MenuEntry[] = !canOrder
    ? []
    : draft
      ? [{ label: "Discard draft", tone: "danger", onSelect: () => setDoing("cancel") }]
      : status === "ordered"
        ? [{ label: "Cancel order", tone: "danger", onSelect: () => setDoing("cancel") }]
        : status === "part"
          ? [{ label: "Close order", onSelect: () => setDoing("close") }]
          : status === "closed"
            ? [
                {
                  label: "Open again",
                  onSelect: () => run(() => endOrder({ id: order.id, to: "open" }), `${number} is open again.`),
                },
              ]
            : [];

  const name = (item: OrderItem) => (
    <>
      <span className={styles.item}>{item.name}</span>
      {item.size ? <span className={supplierStyles.size}>{item.size}</span> : null}
    </>
  );
  const facts = [
    ["For", DIVISION_WORDS[order.division].name],
    [
      draft ? "Made" : "Ordered",
      [day.format(new Date(order.orderedAt ?? order.createdAt)), order.who].filter(Boolean).join(" · "),
    ],
    ["Wanted by", order.expectedOn && dayText(order.expectedOn)],
    ["Note", order.note],
    ["Cancelled", order.cancelledReason],
  ].filter(([, value]) => value);
  const contact = [
    ["Contact", supplier.contactName],
    ["Phone", supplier.phone && <a href={`tel:${supplier.phone.replace(/[^\d+]/g, "")}`}>{supplier.phone}</a>],
    ["Email", supplier.email && <a href={`mailto:${supplier.email}`}>{supplier.email}</a>],
    ["Account", supplier.accountNumber],
  ].filter(([, value]) => value) as [string, React.ReactNode][];
  const { narrow } = supplierStyles;

  return (
    <div className={`${adminStyles.editorPage} ${supplierStyles.quiet}`}>
      <PageHeader
        sticky
        title={
          <span className={supplierStyles.title}>
            {number}
            <Badge tone={ORDER_STATUS_TONE[status]}>{ORDER_STATUS_LABEL[status]}</Badge>
          </span>
        }
        actions={
          <>
            {canOrder && levels && (draft || status === "ordered") ? (
              <Button onClick={() => setDoing("edit")}>
                <Pencil size={16} aria-hidden="true" />
                Edit
              </Button>
            ) : null}
            {status === "cancelled" ? null : (
              <>
                <Button onClick={print}>
                  <Printer size={16} aria-hidden="true" />
                  Print
                </Button>
                <Button
                  onClick={() =>
                    void copyText(orderAsText(order, sender)).then((ok) =>
                      ok ? flash(`${number} copied.`, "good") : flash("The order could not be copied.", "bad"),
                    )
                  }
                >
                  <Copy size={16} aria-hidden="true" />
                  Copy as text
                </Button>
              </>
            )}
            {more.length ? (
              <Menu label="More actions" iconOnly trigger={<MoreHorizontal aria-hidden="true" />} items={more} />
            ) : null}
            {draft && canOrder ? (
              <Button
                variant="primary"
                pending={pending && doing === null}
                pendingLabel="Saving…"
                onClick={() =>
                  run(() => markOrdered({ id: order.id, version: order.version }), `${number} is marked as ordered.`)
                }
              >
                Mark as ordered
              </Button>
            ) : mayReceive ? (
              <Button variant="primary" onClick={() => setDoing("receive")}>
                <PackagePlus size={16} aria-hidden="true" />
                Receive items
              </Button>
            ) : null}
          </>
        }
      >
        <Link href="/purchase-orders" className={supplierStyles.back}>
          <ArrowLeft aria-hidden="true" />
          Purchase orders
        </Link>
      </PageHeader>

      <div className={supplierStyles.detail}>
        <section className={adminStyles.productsCard} aria-label="Items">
          <div className={supplierStyles.scroll}>
            <table
              className={`${adminStyles.table} ${supplierStyles.stock} ${styles.ordered}`}
              aria-label="Items ordered"
            >
              <colgroup>
                <col />
                <col className={styles.colCount} />
                {came ? (
                  <>
                    <col className={`${styles.colCount} ${narrow}`} />
                    <col className={styles.colCount} />
                  </>
                ) : null}
                {seesCosts ? (
                  <>
                    <col className={`${styles.colTotal} ${narrow}`} />
                    <col className={`${styles.colTotal} ${narrow}`} />
                  </>
                ) : null}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Ordered</th>
                  {came ? (
                    <>
                      <th scope="col" className={narrow}>
                        Received
                      </th>
                      <th scope="col">{status === "closed" ? "Not coming" : "To come"}</th>
                    </>
                  ) : null}
                  {seesCosts ? (
                    <>
                      <th scope="col" className={narrow}>
                        Cost
                      </th>
                      <th scope="col" className={narrow}>
                        Total
                      </th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>{name(l)}</td>
                    <td>{formatQuantity(l.quantity, l.unit)}</td>
                    {came ? (
                      <>
                        <td className={narrow}>{formatQuantity(l.received, l.unit)}</td>
                        <td>
                          {leftOf(l) ? formatQuantity(leftOf(l), l.unit) : <span className={adminStyles.muted}>—</span>}
                        </td>
                      </>
                    ) : null}
                    {seesCosts ? (
                      <>
                        <td className={narrow}>
                          {l.unitCostCents === null ? (
                            <span className={adminStyles.muted}>—</span>
                          ) : (
                            costText(l.unitCostCents, l.unit)
                          )}
                          {costDiffers(l.unitCostCents, l.invoiceCostCents) ? (
                            <span className={`${styles.small} ${styles.differs}`}>
                              Invoice {costText(l.invoiceCostCents!, l.unit)}
                            </span>
                          ) : null}
                        </td>
                        <td className={narrow}>
                          {l.unitCostCents === null ? (
                            <span className={adminStyles.muted}>—</span>
                          ) : (
                            <Money cents={lineCents(l.quantity, l.unitCostCents)} />
                          )}
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
                {others.map((o) => (
                  <tr key={o.id}>
                    <td>
                      {name(o)}
                      <span className={styles.small}>Not ordered, {formatQuantity(o.received, o.unit)} came</span>
                    </td>
                    <td className={adminStyles.muted}>—</td>
                    <td className={narrow}>{formatQuantity(o.received, o.unit)}</td>
                    <td className={adminStyles.muted}>—</td>
                    {seesCosts ? (
                      <>
                        <td className={narrow} />
                        <td className={narrow} />
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
              {total === null ? null : (
                <tfoot className={narrow}>
                  <tr className={styles.total}>
                    <td colSpan={came ? 5 : 3}>Total</td>
                    <td>
                      <Money cents={total} />
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        <div className={supplierStyles.side}>
          <Panel className={adminStyles.card} title="Supplier" headingLevel={2}>
            <dl className={styles.facts}>
              <div>
                <dt>Name</dt>
                <dd>
                  <Link href={`/suppliers/${supplier.id}`}>{supplier.name}</Link>
                </dd>
              </div>
              {contact.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel className={adminStyles.card} title="Details" headingLevel={2}>
            <dl className={styles.facts}>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          {order.deliveries.length ? (
            <Panel className={adminStyles.card} title="Deliveries" headingLevel={2}>
              <ul className={styles.arrived}>
                {order.deliveries.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => setDoing({ delivery: d.id })}
                      {...preload.row(d.id)}
                      {...preload.focus(d.id)}
                    >
                      {[time.format(new Date(d.receivedAt)), d.who].filter(Boolean).join(" · ")}
                      {d.takenBack ? <Badge tone="neutral">Taken back</Badge> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>

      <PrintedOrder order={order} sender={sender} date={day.format(new Date(order.orderedAt ?? order.createdAt))} />

      {doing === "edit" && levels ? (
        <OrderPanel
          stock={stock}
          suppliers={suppliers}
          order={order}
          today={today}
          onClose={() => setDoing(null)}
          onSaved={() => {
            setDoing(null);
            flash(`${number} saved.`, "good");
          }}
        />
      ) : null}
      {doing === "receive" && answer ? (
        <ReceivePanel
          stock={stock}
          start={order.division}
          suppliers={
            suppliers.some((s) => s.id === supplier.id)
              ? suppliers
              : [...suppliers, { id: supplier.id, name: supplier.name }]
          }
          orders={expected}
          order={answer}
          onClose={() => setDoing(null)}
          onSaved={(message) => {
            setDoing(null);
            flash(message, "good");
          }}
        />
      ) : null}
      {typeof doing === "object" && doing ? (
        <DeliveryPanel
          key={doing.delivery}
          id={doing.delivery}
          supplier={supplier.name}
          load={preload.load}
          timeZone={timeZone}
          onClose={() => setDoing(null)}
          onSaved={(message) => flash(message, "good")}
        />
      ) : null}
      <ConfirmDialog
        open={doing === "close" || (doing === "cancel" && draft)}
        title={draft ? "Discard this draft?" : `Close ${number}?`}
        body={draft ? `${number} is removed from the list.` : "What has not come is no longer waited for."}
        confirmLabel={draft ? "Discard" : "Close order"}
        cancelLabel="Back"
        tone={draft ? "danger" : "primary"}
        pending={pending}
        onConfirm={() =>
          run(() => endOrder({ id: order.id, to: draft ? "cancelled" : "closed" }), `${number} is closed.`)
        }
        onCancel={() => setDoing(null)}
      />
      <Dialog
        open={doing === "cancel" && !draft}
        onClose={() => setDoing(null)}
        title={`Cancel ${number}?`}
        description="Tell the supplier too: nothing is sent from here."
        size="sm"
        footer={
          <>
            <Button onClick={() => setDoing(null)} disabled={pending}>
              Back
            </Button>
            <Button
              variant="danger-solid"
              pending={pending}
              pendingLabel="Saving…"
              onClick={() => {
                if (!reason.trim()) return setProblem("Say why");
                run(() => endOrder({ id: order.id, to: "cancelled", reason }), `${number} is cancelled.`);
              }}
            >
              Cancel order
            </Button>
          </>
        }
      >
        <Field label="Reason" required error={problem ?? undefined}>
          <Input
            maxLength={300}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setProblem(null);
            }}
          />
        </Field>
      </Dialog>
      {region}
    </div>
  );
}
