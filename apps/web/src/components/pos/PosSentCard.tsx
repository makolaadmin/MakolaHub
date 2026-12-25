"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button, IconButton, Money } from "@makola/ui";
import { ActionButton } from "@makola/ui/pos";
import { getOrder, type PosFailure } from "@/lib/pos/actions";
import type { PosOrder, PosRegisterInfo } from "@/lib/pos/types";
import { OrderTender } from "./OrderTender";
import { GroupChip, PaymentPill, timeOf } from "./status";
import { useLive, type LiveSource } from "./useLive";
import styles from "./register.module.css";

interface Props {
  readonly info: PosRegisterInfo;
  readonly order: PosOrder;
  readonly live: LiveSource;
  readonly offline: boolean;
  readonly onChange: (order: PosOrder) => void;
  readonly onNewOrder: () => void;
  readonly onViewOrder: () => void;
  readonly onFailure: (failure: PosFailure) => void;
}

function readyLine(order: PosOrder, info: PosRegisterInfo, timezone: string): string | null {
  const collected = order.groups.filter((g) => g.method === "pickup");
  // The Kitchen's part takes longest; a Store-only phone order has its own time.
  const part = collected.find((g) => g.division_code === "kitchen") ?? collected[0];
  if (!part) return null;
  if (part.status === "ready") return "Ready now";
  if (part.scheduled_for) return `Pickup ${timeOf(part.scheduled_for, timezone)}`;
  const outlet = info.outlets.find((o) => o.id === part.division_location_id);
  return outlet ? `About ${outlet.prep_minutes_min}–${outlet.prep_minutes_max} min` : null;
}

/**
 * "Order sent" (UI_UX §3.4, FR-P-11): the display number, each group's label and
 * live status, the customer, payment status and the estimated ready time. Take
 * payment records the counter payment (FR-P-09); New Order clears the register.
 */
export function PosSentCard({ info, order, live, offline, onChange, onNewOrder, onViewOrder, onFailure }: Props) {
  const timezone = info.location?.timezone ?? "America/Chicago";
  const [paying, setPaying] = useState(false);
  const [change, setChange] = useState<number | null>(null);
  const owed = order.due_cents;
  const canPay =
    owed > 0 &&
    order.payment_status !== "voided" &&
    order.status !== "cancelled" &&
    order.groups.every((g) => info.outlets.find((o) => o.id === g.division_location_id)?.can_record_payment);

  useLive(
    live,
    () => {
      void getOrder(order.id).then((result) => {
        if (result.ok) onChange(result.order);
      });
    },
    true,
  );

  const kitchenOnly = order.groups.every((g) => g.division_code === "kitchen");
  const ready = readyLine(order, info, timezone);

  return (
    <div className={styles.sent}>
      <div className={styles.groupHead}>
        <span />
        <IconButton label="Close and start a new order" icon={<X />} onClick={onNewOrder} />
      </div>
      <span className={styles.check} aria-hidden="true">
        <Check />
      </span>
      <h2>
        {order.addon_to ? `Add-on to ${order.addon_to} sent` : kitchenOnly ? "Order sent to kitchen" : "Order sent"}
      </h2>
      <div className={styles.numberBox}>
        <span>{order.addon_to ? "Add-on number" : "Order number"}</span>
        <strong>{order.number}</strong>
        <small>{order.order_ref}</small>
      </div>
      <dl className={styles.details}>
        <div>
          <dt>Status</dt>
          <dd>
            {order.groups.map((g) => (
              <span key={g.id} title={g.label}>
                <GroupChip group={g} />
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt>Groups</dt>
          <dd>{order.groups.map((g) => g.label).join(" · ")}</dd>
        </div>
        <div>
          <dt>Customer</dt>
          <dd>{order.customer ?? "Walk-in"}</dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>
            <PaymentPill status={order.payment_status} />
          </dd>
        </div>
        <div>
          <dt>Order type</dt>
          <dd>{order.channel === "phone" ? "Call-in" : "Walk-in"}</dd>
        </div>
        {ready ? (
          <div>
            <dt>Estimated ready</dt>
            <dd>{ready}</dd>
          </div>
        ) : null}
        <div>
          <dt>Total</dt>
          <dd>
            <strong>
              <Money cents={order.total_cents} />
            </strong>
          </dd>
        </div>
        {order.owed_cents !== order.total_cents && order.status !== "cancelled" ? (
          <div>
            <dt>Owed now</dt>
            <dd>
              <strong>
                <Money cents={order.owed_cents} />
              </strong>
            </dd>
          </div>
        ) : null}
      </dl>
      {change !== null ? (
        <p className={styles.change} role="status">
          Change due <Money cents={change} />
        </p>
      ) : null}
      <div className={styles.actions}>
        {canPay ? (
          <Button variant="primary" size="lg" onClick={() => setPaying(true)}>
            Take payment · <Money cents={owed} />
          </Button>
        ) : null}
        <ActionButton label="New Order" onClick={onNewOrder} />
        <Button onClick={onViewOrder}>View Order</Button>
      </div>
      <OrderTender
        takesEbt={info.outlets.some((o) => o.ebt_snap)}
        offline={offline}
        order={paying ? order : null}
        onClose={() => setPaying(false)}
        onFailure={(failure) => {
          setPaying(false);
          onFailure(failure);
        }}
        onPaid={(paid, payments) => {
          setPaying(false);
          const cash = payments.find((p) => p.method === "cash");
          setChange(cash ? cash.change_cents : null);
          onChange(paid);
        }}
      />
    </div>
  );
}
