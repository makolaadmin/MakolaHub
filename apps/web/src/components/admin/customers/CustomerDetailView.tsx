"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Link2, Mail, Phone, Trash2, UserRound } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  IconButton,
  Input,
  Money,
  Notice,
  Panel,
  Textarea,
} from "@makola/ui";
import type { CustomerDetail } from "@/lib/admin/customers";
import { customerKind, displayPhone } from "@/lib/admin/customers";
import {
  addCustomerNote,
  blockCustomer,
  deleteCustomerNote,
  unblockCustomer,
  updateCustomerContact,
  type CustomerActionResult,
} from "@/lib/admin/customer-actions";
import { CHANNEL, STATUS, type Status } from "../orders/order-status";
import adminStyles from "../admin.module.css";
import styles from "./customers.module.css";

type Open = null | "block" | "unblock" | "contact" | { note: string };

/** One customer (FR-M-10): contact, their orders here, shared staff notes, and the online-order block. */
export function CustomerDetailView({
  customer,
  timeZone,
  points,
}: {
  customer: CustomerDetail;
  timeZone: string;
  /** The points card (ADR-079), after the summary. */
  points?: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState({ name: "", phone: "", email: "" });
  const editContact = () => {
    setContact({ name: customer.name ?? "", phone: displayPhone(customer.phone), email: customer.email ?? "" });
    setError(null);
    setOpen("contact");
  };

  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
  const dayTime = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const blocked = customer.blocked_at !== null;

  const run = (action: () => Promise<CustomerActionResult>, after?: () => void) =>
    startTransition(async () => {
      const outcome = await action();
      setError(outcome.ok ? null : (outcome.error ?? null));
      if (outcome.ok) {
        setOpen(null);
        after?.();
      }
      router.refresh();
    });

  return (
    <div className={styles.detail}>
      {error && open !== "contact" ? (
        <p className={`${adminStyles.flash} ${adminStyles.flashError}`} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.main}>
        <Panel className={adminStyles.card} title="Orders" headingLevel={2}>
          {customer.orders.length === 0 ? (
            <p className={styles.empty}>No orders here yet.</p>
          ) : (
            <div className={styles.ordersScroll}>
              <table className={styles.ordersMini} aria-label="Orders">
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Placed</th>
                    <th scope="col">Channel</th>
                    <th scope="col">Status</th>
                    <th scope="col" className={styles.num}>
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {customer.orders.map((o) => {
                    const status = STATUS[o.status as Status];
                    return (
                      <tr key={o.group_id}>
                        <td>
                          <Link href={`/${o.division_code}/orders/${o.group_id}`}>{o.number}</Link>
                        </td>
                        <td className={`${styles.nowrap} ${styles.muted}`}>{dayTime.format(new Date(o.placed_at))}</td>
                        <td className={styles.muted}>{CHANNEL[o.channel] ?? o.channel}</td>
                        <td>
                          <Badge tone={status?.tone ?? "neutral"}>
                            {o.cancel_reason === "Not collected" ? "Not collected" : (status?.label ?? o.status)}
                          </Badge>
                        </td>
                        <td className={styles.num}>
                          <Money cents={o.total_cents} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel className={adminStyles.card} title="Staff notes" headingLevel={2}>
          {customer.notes.length === 0 ? (
            <p className={styles.empty}>No notes. Customers never see them.</p>
          ) : (
            <ul className={styles.notes}>
              {customer.notes.map((n) => (
                <li key={n.id}>
                  <p className={styles.noteText}>
                    {n.body}
                    <small>
                      {n.author} · {dayTime.format(new Date(n.created_at))}
                    </small>
                  </p>
                  {customer.can_manage ? (
                    <IconButton
                      label="Remove note"
                      icon={<Trash2 size={16} />}
                      size="sm"
                      variant="ghost"
                      onClick={() => setOpen({ note: n.id })}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {customer.can_manage ? (
            <form
              className={styles.noteForm}
              onSubmit={(event) => {
                event.preventDefault();
                if (!note.trim()) return;
                run(
                  () => addCustomerNote(customer.id, note),
                  () => setNote(""),
                );
              }}
            >
              <Field label="Add a note" hint="Every division sees it, e.g. allergies or pickup habits.">
                <Textarea value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} />
              </Field>
              <div>
                <Button type="submit" size="sm" disabled={!note.trim()} pending={pending && open === null}>
                  Add note
                </Button>
              </div>
            </form>
          ) : null}
        </Panel>
      </div>

      <div className={styles.side}>
        <Panel className={adminStyles.card} title="Contact" headingLevel={2}>
          <div className={styles.facts}>
            <p className={styles.fact}>
              <UserRound aria-hidden="true" />
              {customerKind(customer)}
              <span className={styles.factMuted}>since {day.format(new Date(customer.created_at))}</span>
            </p>
            {customer.email ? (
              <p className={styles.fact}>
                <Mail aria-hidden="true" />
                <a href={`mailto:${customer.email}`}>{customer.email}</a>
              </p>
            ) : null}
            {customer.phone ? (
              <p className={styles.fact}>
                <Phone aria-hidden="true" />
                <a href={`tel:${customer.phone}`}>{displayPhone(customer.phone)}</a>
              </p>
            ) : null}
            {customer.guest_records > 0 ? (
              <p className={styles.fact}>
                <Link2 aria-hidden="true" />
                <span className={styles.factMuted}>
                  {customer.guest_records} guest {customer.guest_records === 1 ? "checkout" : "checkouts"} joined this
                  account
                </span>
              </p>
            ) : null}
            {customer.stats.first_order_at ? (
              <p className={styles.fact}>
                <CalendarDays aria-hidden="true" />
                <span className={styles.factMuted}>
                  First order {day.format(new Date(customer.stats.first_order_at))}
                </span>
              </p>
            ) : null}
          </div>
          {customer.can_manage ? (
            <div>
              <Button size="sm" variant="default" onClick={editContact}>
                Edit contact
              </Button>
            </div>
          ) : null}
        </Panel>

        <Panel className={adminStyles.card} title="Summary" headingLevel={2}>
          <dl className={styles.stats}>
            <div>
              <dt>Orders</dt>
              <dd>{customer.stats.orders}</dd>
            </div>
            <div>
              <dt>Spent</dt>
              <dd>
                <Money cents={customer.stats.spent_cents} />
              </dd>
            </div>
            <div>
              <dt>Not collected</dt>
              <dd data-warn={customer.stats.not_collected > 0 ? "" : undefined}>{customer.stats.not_collected}</dd>
            </div>
          </dl>
        </Panel>

        {points}

        <Panel className={adminStyles.card} title="Online ordering" headingLevel={2}>
          <div className={styles.blockState}>
            {blocked ? (
              <>
                <p className={styles.reason}>
                  {customer.blocked_reason}
                  <small>
                    Blocked {day.format(new Date(customer.blocked_at!))}
                    {customer.blocked_by ? ` by ${customer.blocked_by}` : ""}
                  </small>
                </p>
                <p className={styles.hint}>
                  They cannot order online, as an account or as a guest. The till still serves them.
                </p>
                {customer.can_manage ? (
                  <Button size="sm" variant="default" onClick={() => setOpen("unblock")}>
                    Unblock
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <p className={styles.hint}>Allowed. Blocking stops online orders only; the till still serves them.</p>
                {customer.can_manage ? (
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => {
                      setReason("");
                      setOpen("block");
                    }}
                  >
                    Block online orders
                  </Button>
                ) : null}
              </>
            )}
            {!customer.can_manage ? (
              <p className={styles.hint}>View only. A manager blocks customers and writes notes.</p>
            ) : null}
          </div>
        </Panel>
      </div>

      <Dialog
        open={open === "block"}
        onClose={() => setOpen(null)}
        title="Block online orders?"
        size="sm"
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!reason.trim()}
              pending={pending}
              onClick={() => run(() => blockCustomer(customer.id, reason))}
            >
              Block
            </Button>
          </>
        }
      >
        <Field
          label="Reason"
          hint="Staff see it on this page. The customer is told only that online orders are not available."
        >
          <Textarea value={reason} maxLength={300} rows={3} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </Dialog>

      <Dialog
        open={open === "contact"}
        onClose={() => setOpen(null)}
        title="Edit contact"
        size="sm"
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!contact.name.trim()}
              pending={pending}
              onClick={() => run(() => updateCustomerContact(customer.id, contact))}
            >
              Save
            </Button>
          </>
        }
      >
        <div className={styles.contactForm}>
          {error ? (
            <Notice tone="bad" live>
              {error}
            </Notice>
          ) : null}
          <Field label="Name" required>
            <Input
              value={contact.name}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
            />
          </Field>
          <Field label="Phone">
            <Input
              type="tel"
              value={contact.phone}
              maxLength={30}
              autoComplete="off"
              onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
            />
          </Field>
          <Field
            label="Email"
            hint={
              customer.has_account ? "Their sign-in address. Only they can change it, in their account." : undefined
            }
          >
            <Input
              type="email"
              value={contact.email}
              maxLength={254}
              autoComplete="off"
              disabled={customer.has_account}
              onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
            />
          </Field>
        </div>
      </Dialog>

      <ConfirmDialog
        open={open === "unblock"}
        title="Unblock this customer?"
        body="They can order online again straight away."
        confirmLabel="Unblock"
        tone="primary"
        pending={pending}
        onConfirm={() => run(() => unblockCustomer(customer.id))}
        onCancel={() => setOpen(null)}
      />

      <ConfirmDialog
        open={typeof open === "object" && open !== null}
        title="Remove this note?"
        body="Every division stops seeing it."
        confirmLabel="Remove"
        pending={pending}
        onConfirm={() => {
          if (typeof open === "object" && open) run(() => deleteCustomerNote(customer.id, open.note));
        }}
        onCancel={() => setOpen(null)}
      />
    </div>
  );
}
