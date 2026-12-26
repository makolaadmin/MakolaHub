"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, FileWarning, Mail, ScanLine } from "lucide-react";
import { Badge, Button, Money } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import type { MissingInvoice, OwedSupplier, PayRun, PayRunTab, WaitingCheck } from "@/lib/admin/pay-run";
import { leftOn } from "@/lib/admin/pay-run";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { ViewTiles } from "../ViewTiles";
import { AddInvoicePanel } from "./AddInvoicePanel";
import { DeliveryPanel } from "./DeliveryPanel";
import { PayPanel, PickupPanel } from "./PayRunPanels";
import styles from "./pay-run.module.css";

type Open =
  | { kind: "delivery"; id: string; supplier: string }
  | { kind: "pay"; supplier: OwedSupplier }
  | { kind: "invoice"; missing: MissingInvoice }
  | { kind: "pickup"; check: WaitingCheck };

/**
 * Inventory → Pay run (ADR-134): the week's paying in one place. Those who pay see what is owed,
 * by supplier, oldest first, and pay several invoices with one check; whoever takes deliveries in
 * adds the invoices that came later and says who collected each check.
 */
export function PayRunView({ run, timeZone, tab: first }: { run: PayRun; timeZone: string; tab: PayRunTab }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [tab, setTab] = useState<PayRunTab>(run.canPay || first !== "pay" ? first : "missing");
  const [open, setOpen] = useState<Open | null>(null);
  const received = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" });
  const onDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  const divisions = new Set([
    ...run.suppliers.flatMap((s) => s.invoices.map((i) => i.division)),
    ...run.missing.map((m) => m.division),
  ]);
  const both = divisions.size > 1;
  const saved = (message: string) => {
    setOpen(null);
    router.refresh();
    flash(message, "good");
  };

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Pay run</h1>
      </header>

      <ViewTiles
        label="Show"
        tiles={[
          ...(run.canPay
            ? [{ value: "pay" as const, label: "To pay", icon: <Banknote />, count: run.counts.toPay }]
            : []),
          { value: "missing", label: "Invoice missing", icon: <FileWarning />, count: run.counts.missing },
          { value: "checks", label: "Checks waiting", icon: <Mail />, count: run.counts.checks },
        ]}
        value={tab}
        onChange={(next) => {
          setTab(next);
          window.history.replaceState(null, "", `?tab=${next}`);
        }}
      />

      {tab === "pay" ? (
        run.suppliers.length === 0 ? (
          <section className={adminStyles.productsCard} aria-label="To pay">
            <EmptyList icon={<Banknote />}>Nothing to pay</EmptyList>
          </section>
        ) : (
          <div className={styles.suppliers}>
            {run.suppliers.map((supplier) => (
              <section key={supplier.id} className={adminStyles.productsCard} aria-label={supplier.name}>
                <div className={styles.head}>
                  <div>
                    <h2>
                      <Link href={`/suppliers/${supplier.id}`}>{supplier.name}</Link>
                    </h2>
                    <p>
                      {[
                        supplier.invoices.length === 1 ? "1 invoice" : `${supplier.invoices.length} invoices`,
                        `oldest ${received.format(new Date(supplier.oldest))}`,
                        supplier.unknown > 0 && `${supplier.unknown} without a total`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className={styles.owed}>
                    {supplier.owedCents === 0 && supplier.unknown > 0 ? (
                      <span className={adminStyles.muted}>No total yet</span>
                    ) : (
                      <Money cents={supplier.owedCents} />
                    )}
                  </span>
                  <Button onClick={() => setOpen({ kind: "pay", supplier })}>Pay</Button>
                </div>
                <table className={`${adminStyles.table} ${styles.table}`} aria-label={`${supplier.name}'s invoices`}>
                  <colgroup>
                    <col className={styles.colDay} />
                    <col />
                    <col className={styles.colMoney} />
                    <col className={styles.colMoney} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Received</th>
                      <th scope="col">Invoice</th>
                      <th scope="col">Total</th>
                      <th scope="col">Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplier.invoices.map((invoice) => {
                      const left = leftOn(invoice);
                      const words = [
                        invoice.invoiceNumber ?? "No number",
                        both && DIVISION_WORDS[invoice.division].name,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      const view = () => setOpen({ kind: "delivery", id: invoice.id, supplier: supplier.name });
                      return (
                        <tr key={invoice.id} onClick={view}>
                          <td>
                            <button type="button" className={styles.open} onClick={view}>
                              {received.format(new Date(invoice.receivedAt))}
                            </button>
                          </td>
                          <td>
                            <span className={styles.invoice}>
                              <span className={adminStyles.muted}>{words}</span>
                              {invoice.hasInvoice ? null : <Badge tone="warn">Invoice missing</Badge>}
                            </span>
                          </td>
                          <td>
                            {invoice.totalCents === null ? (
                              <span className={adminStyles.muted}>No total yet</span>
                            ) : (
                              <Money cents={invoice.totalCents} />
                            )}
                          </td>
                          <td>{left === null ? null : <Money cents={left} />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        )
      ) : null}

      {tab === "missing" ? (
        <section className={adminStyles.productsCard} aria-label="Invoice missing">
          {run.missing.length === 0 ? (
            <EmptyList icon={<FileWarning />}>Every delivery has its invoice</EmptyList>
          ) : (
            <table className={`${adminStyles.table} ${styles.table}`} aria-label="Deliveries without an invoice">
              <colgroup>
                <col className={styles.colDay} />
                <col />
                <col className={styles.colBy} />
                <col className={styles.colAction} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Received</th>
                  <th scope="col">Supplier</th>
                  <th scope="col">By</th>
                  <th scope="col">
                    <span className="sr-only">Add invoice</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {run.missing.map((missing) => (
                  <tr key={missing.id} onClick={() => setOpen({ kind: "invoice", missing })}>
                    <td>{received.format(new Date(missing.receivedAt))}</td>
                    <td>
                      {missing.supplier}
                      {both ? (
                        <span className={adminStyles.muted}> · {DIVISION_WORDS[missing.division].name}</span>
                      ) : null}
                    </td>
                    <td className={adminStyles.muted}>{missing.who}</td>
                    <td>
                      <Button
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpen({ kind: "invoice", missing });
                        }}
                      >
                        <ScanLine size={16} aria-hidden="true" />
                        Add invoice
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : null}

      {tab === "checks" ? (
        <section className={adminStyles.productsCard} aria-label="Checks waiting">
          {run.checks.length === 0 ? (
            <EmptyList icon={<Mail />}>No checks waiting</EmptyList>
          ) : (
            <table className={`${adminStyles.table} ${styles.table}`} aria-label="Checks waiting for pickup">
              <colgroup>
                <col className={styles.colDay} />
                <col />
                <col className={styles.colNumber} />
                {run.canPay ? <col className={styles.colMoney} /> : null}
                <col className={styles.colBy} />
                <col className={styles.colAction} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Written</th>
                  <th scope="col">Supplier</th>
                  <th scope="col">Check</th>
                  {run.canPay ? <th scope="col">Amount</th> : null}
                  <th scope="col">By</th>
                  <th scope="col">
                    <span className="sr-only">Picked up</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {run.checks.map((check) => (
                  <tr key={check.id} onClick={() => setOpen({ kind: "pickup", check })}>
                    <td>{onDay.format(new Date(`${check.paidOn}T00:00:00Z`))}</td>
                    <td>
                      {check.supplier}
                      {check.invoices > 1 ? (
                        <span className={adminStyles.muted}> · {check.invoices} invoices</span>
                      ) : null}
                    </td>
                    <td>{check.reference ?? <span className={adminStyles.muted}>No number</span>}</td>
                    {run.canPay ? (
                      <td>{check.amountCents === null ? null : <Money cents={check.amountCents} />}</td>
                    ) : null}
                    <td className={adminStyles.muted}>{check.who}</td>
                    <td>
                      <Button
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpen({ kind: "pickup", check });
                        }}
                      >
                        Picked up
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : null}

      {open?.kind === "delivery" ? (
        <DeliveryPanel
          key={open.id}
          id={open.id}
          supplier={open.supplier}
          timeZone={timeZone}
          onClose={() => setOpen(null)}
          onSaved={(message) => {
            router.refresh();
            flash(message, "good");
          }}
        />
      ) : null}
      {open?.kind === "pay" ? (
        <PayPanel supplier={open.supplier} timeZone={timeZone} onClose={() => setOpen(null)} onSaved={saved} />
      ) : null}
      {open?.kind === "invoice" ? (
        <AddInvoicePanel
          deliveryId={open.missing.id}
          outletId={open.missing.outletId}
          supplier={open.missing.supplier}
          onClose={() => setOpen(null)}
          onSaved={saved}
        />
      ) : null}
      {open?.kind === "pickup" ? (
        <PickupPanel check={open.check} canPay={run.canPay} onClose={() => setOpen(null)} onSaved={saved} />
      ) : null}
      {region}
    </>
  );
}
