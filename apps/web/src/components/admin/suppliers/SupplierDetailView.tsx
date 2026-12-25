"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Hash, Mail, Package, Pencil, Phone, Truck, UserRound, Warehouse } from "lucide-react";
import { Badge, Button, Money, Panel } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import {
  DELIVERIES_PER_PAGE,
  DELIVERY_STATUS_LABEL,
  DELIVERY_STATUS_TONE,
  type DeliveryPage,
} from "@/lib/admin/deliveries";
import { openDelivery, supplierDeliveries } from "@/lib/admin/delivery-actions";
import { formatQuantity } from "@/lib/admin/stock";
import type { SupplierDetail, SupplierItem } from "@/lib/admin/suppliers";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { PageHeader } from "../PageHeader";
import { usePreload } from "../usePreload";
import { DeliveryPanel, deliveryOpened } from "./DeliveryPanel";
import { SupplierPanel } from "./SupplierPanel";
import styles from "./suppliers.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";
import { ViewTiles } from "../ViewTiles";

type Tab = "items" | "deliveries";

interface Query {
  readonly toPay: boolean;
  readonly page: number;
}

/**
 * One supplier (ADR-110): its deliveries, with what is paid and what is not (ADR-112), or what
 * we get from it by item with the last cost, beside how to reach it. A delivery opens in a
 * panel, where its invoice is read and paid; deliveries come in on Stock.
 */
export function SupplierDetailView({
  supplier,
  both,
  deliveries,
  timeZone,
}: {
  supplier: SupplierDetail;
  /** Whether the person sees the Kitchen's stock and the Store's. */
  both: boolean;
  /** The first page. */
  deliveries: DeliveryPage;
  timeZone: string;
}) {
  const { flash, region } = useAdminFlash();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>("deliveries");
  const [open, setOpen] = useState<string | null>(null);
  /** Another page, or only those to pay; without one, the page the server sent. */
  const [later, setLater] = useState<(DeliveryPage & Query) | null>(null);
  const [toPay, setToPay] = useState(false);
  const [pending, start] = useTransition();
  const items = usePages(supplier.items);
  const { rows, total, page } = later ?? { ...deliveries, page: 1 };
  // A delivery starts loading when the pointer rests on its row, so its panel usually opens filled.
  const preload = usePreload(openDelivery, deliveryOpened, rows);
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });

  const load = (query: Query) => {
    setToPay(query.toPay);
    if (query.page === 1 && !query.toPay) return setLater(null);
    start(async () => {
      let result = await supplierDeliveries({ supplierId: supplier.id, ...query });
      // The last one on a page was paid: the page before it.
      if (result.ok && !result.rows.length && query.page > 1) {
        query = { ...query, page: query.page - 1 };
        result = await supplierDeliveries({ supplierId: supplier.id, ...query });
      }
      if (!result.ok) return flash(result.error, "bad");
      setLater({ rows: result.rows, total: result.total, ...query });
    });
  };

  const contact = [
    { icon: <UserRound aria-hidden="true" />, label: "Contact", value: supplier.contactName },
    {
      icon: <Phone aria-hidden="true" />,
      label: "Phone",
      value: supplier.phone ? <a href={`tel:${supplier.phone.replace(/[^\d+]/g, "")}`}>{supplier.phone}</a> : null,
    },
    {
      icon: <Mail aria-hidden="true" />,
      label: "Email",
      value: supplier.email ? <a href={`mailto:${supplier.email}`}>{supplier.email}</a> : null,
    },
    { icon: <Hash aria-hidden="true" />, label: "Account number", value: supplier.accountNumber },
    {
      icon: <Warehouse aria-hidden="true" />,
      label: "Assets",
      value: supplier.assets ? (
        <Link href={`/assets?supplier=${supplier.id}`}>
          {supplier.assets === 1 ? "1 asset" : `${supplier.assets} assets`}
        </Link>
      ) : null,
    },
  ].filter((fact) => fact.value);

  return (
    <div className={`${adminStyles.editorPage} ${styles.quiet}`}>
      <PageHeader
        sticky
        title={
          <span className={styles.title}>
            {supplier.name}
            {supplier.isActive ? null : <Badge tone="neutral">Off</Badge>}
          </span>
        }
        actions={
          supplier.canEdit ? (
            <Button onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden="true" />
              Edit
            </Button>
          ) : null
        }
      >
        <Link href="/suppliers" className={styles.back}>
          <ArrowLeft aria-hidden="true" />
          Suppliers
        </Link>
      </PageHeader>

      <div className={styles.detail} data-contact-only={supplier.seesStock ? undefined : ""}>
        {supplier.seesStock ? (
          <div className={styles.main}>
            <ViewTiles
              label="Show"
              tiles={[
                { value: "deliveries", label: "Deliveries", icon: <Truck />, count: deliveries.total },
                { value: "items", label: "Items", icon: <Package />, count: supplier.items.length },
              ]}
              value={tab}
              onChange={setTab}
              aside={
                supplier.canPay && tab === "deliveries" ? (
                  <span className={adminStyles.filterSelect}>
                    <select
                      aria-label="Paid or not"
                      value={toPay ? "pay" : "all"}
                      onChange={(event) => load({ toPay: event.target.value === "pay", page: 1 })}
                    >
                      <option value="all">All deliveries</option>
                      <option value="pay">To pay</option>
                    </select>
                    <ChevronDown aria-hidden="true" />
                  </span>
                ) : null
              }
            />
            <section className={adminStyles.productsCard} aria-label="Stock">
              {tab === "items" ? (
                supplier.items.length === 0 ? (
                  <EmptyList icon={<Package />}>Nothing received yet</EmptyList>
                ) : (
                  <div className={styles.scroll}>
                    <table className={`${adminStyles.table} ${styles.stock}`} aria-label="Items">
                      <colgroup>
                        <col />
                        <col className={styles.colDay} />
                        <col className={`${styles.colQuantity} ${styles.narrow}`} />
                        <col className={styles.colCost} />
                      </colgroup>
                      <thead>
                        <tr>
                          <th scope="col">Item</th>
                          <th scope="col">Last received</th>
                          <th scope="col" className={styles.narrow}>
                            Quantity
                          </th>
                          <th scope="col">Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.rows.map((item) => (
                          <tr key={`${item.division}:${item.variantId}`}>
                            <td>
                              <ItemName item={item} both={both} />
                            </td>
                            <td className={adminStyles.muted}>{day.format(new Date(item.lastReceivedAt))}</td>
                            <td className={styles.narrow}>{formatQuantity(item.lastQuantity, item.unit)}</td>
                            <td>
                              <Cost cents={item.lastCostCents} unit={item.unit} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : rows.length === 0 ? (
                <EmptyList icon={<Truck />}>{toPay ? "Nothing to pay" : "Nothing received yet"}</EmptyList>
              ) : (
                <div className={styles.scroll} aria-busy={pending || undefined}>
                  <table
                    className={`${adminStyles.table} ${styles.stock} ${styles.deliveries}`}
                    aria-label="Deliveries"
                  >
                    <colgroup>
                      <col className={styles.colDay} />
                      <col className={styles.narrow} />
                      <col className={`${styles.colCount} ${styles.narrow}`} />
                      <col className={`${styles.colBy} ${styles.narrow}`} />
                      {supplier.canPay ? <col className={styles.colCost} /> : null}
                      <col className={styles.colStatus} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">Received</th>
                        <th scope="col" className={styles.narrow}>
                          Invoice
                        </th>
                        <th scope="col" className={styles.narrow}>
                          Items
                        </th>
                        <th scope="col" className={styles.narrow}>
                          By
                        </th>
                        {supplier.canPay ? <th scope="col">Total</th> : null}
                        <th scope="col">{supplier.canPay ? "Status" : <span className="sr-only">Status</span>}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((d) => {
                        const invoice = [d.invoiceNumber, both && DIVISION_WORDS[d.division].name]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <tr key={d.id} onClick={() => setOpen(d.id)} {...preload.row(d.id)}>
                            <td>
                              <button
                                type="button"
                                className={styles.open}
                                onClick={() => setOpen(d.id)}
                                {...preload.focus(d.id)}
                              >
                                {day.format(new Date(d.receivedAt))}
                              </button>
                              {invoice ? <span className={styles.phone}>{invoice}</span> : null}
                            </td>
                            <td className={`${adminStyles.muted} ${styles.narrow}`}>{invoice}</td>
                            <td className={`${adminStyles.muted} ${styles.narrow}`}>{d.items}</td>
                            <td className={`${adminStyles.muted} ${styles.narrow}`}>{d.who}</td>
                            {supplier.canPay ? (
                              <td>{d.totalCents === null ? null : <Money cents={d.totalCents} />}</td>
                            ) : null}
                            <td>
                              {d.status ? (
                                <Badge tone={DELIVERY_STATUS_TONE[d.status]}>{DELIVERY_STATUS_LABEL[d.status]}</Badge>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {tab === "items" ? (
                <Pager {...items.pager} quiet />
              ) : (
                <Pager
                  page={page}
                  size={DELIVERIES_PER_PAGE}
                  total={total}
                  onPage={(to) => load({ toPay, page: to })}
                  quiet
                />
              )}
            </section>
          </div>
        ) : null}

        <div className={styles.side}>
          <Panel className={adminStyles.card} title="Contact" headingLevel={2}>
            {contact.length === 0 ? (
              <p className={styles.empty}>No details yet</p>
            ) : (
              <dl className={styles.facts}>
                {contact.map((fact) => (
                  <div key={fact.label}>
                    <dt>
                      {fact.icon}
                      <span className="sr-only">{fact.label}</span>
                    </dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Panel>
          {supplier.notes ? (
            <Panel className={adminStyles.card} title="Notes" headingLevel={2}>
              <p className={styles.notes}>{supplier.notes}</p>
            </Panel>
          ) : null}
        </div>
      </div>

      {editing ? (
        <SupplierPanel
          supplier={supplier}
          onClose={() => setEditing(false)}
          onSaved={(message) => {
            setEditing(false);
            flash(message, "good");
          }}
          onDeleted={() => router.replace("/suppliers?deleted=1")}
        />
      ) : null}
      {open ? (
        <DeliveryPanel
          key={open}
          id={open}
          supplier={supplier.name}
          load={preload.load}
          timeZone={timeZone}
          onClose={() => setOpen(null)}
          onSaved={(message) => {
            if (later) load({ toPay: later.toPay, page: later.page });
            flash(message, "good");
          }}
        />
      ) : null}
      {region}
    </div>
  );
}

function ItemName({ item, both }: { item: Pick<SupplierItem, "name" | "size" | "division">; both: boolean }) {
  const small = [item.size, both && DIVISION_WORDS[item.division].name].filter(Boolean).join(" · ");
  return (
    <>
      <span className={styles.item}>{item.name}</span>
      {small ? <span className={styles.size}>{small}</span> : null}
    </>
  );
}

function Cost({ cents, unit }: { cents: number | null; unit: string }) {
  if (cents === null) return null;
  return (
    <>
      <Money cents={cents} />
      {unit === "each" ? null : <span className={styles.size}>per {unit}</span>}
    </>
  );
}
