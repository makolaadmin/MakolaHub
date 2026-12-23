"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Dialog, Field, Input, Notice, Panel } from "@makola/ui";
import { adjustRewardPoints } from "@/lib/admin/promotion-actions";
import adminStyles from "../admin.module.css";
import styles from "./customers.module.css";

export interface CustomerRewards {
  readonly hasAccount: boolean;
  readonly canAdjust: boolean;
  readonly programs: ReadonlyArray<{
    readonly divisionCode: string;
    readonly divisionName: string;
    readonly isActive: boolean;
    readonly rewardPoints: number;
    readonly balance: number;
    readonly expiresAt: string | null;
    readonly activity: ReadonlyArray<{
      readonly kind: string;
      readonly points: number;
      readonly createdAt: string;
      readonly orderRef: string | null;
      readonly reason: string | null;
      readonly staff: string | null;
    }>;
  }>;
}

const KIND: Record<string, string> = {
  earn: "Earned",
  redeem: "Used",
  return: "Returned (cancelled)",
  reverse: "Taken back (refund)",
  adjust: "Adjusted",
  expire: "Expired",
};

/**
 * A customer's Kitchen points (ADR-079): the balance, when it lapses and the latest
 * changes. customers.manage (with the authenticator code) can add or take away points
 * with a reason; the balance never goes below zero.
 */
export function CustomerPoints({
  customerId,
  rewards,
  timeZone,
}: {
  customerId: string;
  rewards: CustomerRewards;
  timeZone: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const kitchen = rewards.programs.find((p) => p.divisionCode === "kitchen");
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });

  if (!rewards.hasAccount) {
    return (
      <Panel className={adminStyles.card} title="Points" headingLevel={2}>
        <p className={styles.empty}>Points are for customers with an account. Guests do not earn them.</p>
      </Panel>
    );
  }

  const save = () => {
    const n = Number(points.trim());
    if (!/^[+-]?\d{1,6}$/.test(points.trim()) || n === 0)
      return setError("Enter points to add, or a minus to take away.");
    if (!reason.trim()) return setError("Say why, for the record.");
    start(async () => {
      const result = await adjustRewardPoints("kitchen", { customerId, points: n, reason });
      if (result.ok) {
        setOpen(false);
        setPoints("");
        setReason("");
        setError(null);
        router.refresh();
      } else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <Panel className={adminStyles.card} title="Points" headingLevel={2}>
      {kitchen ? (
        <>
          <p className={styles.pointsBalance}>
            <strong>{kitchen.balance}</strong> points
            {kitchen.isActive ? null : <small> · rewards are off</small>}
          </p>
          <p className={styles.hint}>
            {kitchen.balance >= kitchen.rewardPoints
              ? `Enough for a reward (${kitchen.rewardPoints} points).`
              : `${kitchen.rewardPoints - kitchen.balance} more for a reward.`}
            {kitchen.expiresAt ? ` Lapses ${day.format(new Date(kitchen.expiresAt))} without an order.` : ""}
          </p>
          {kitchen.activity.length ? (
            <ul className={styles.pointsList}>
              {kitchen.activity.slice(0, 6).map((a, i) => (
                <li key={i}>
                  <span>
                    {KIND[a.kind] ?? a.kind}
                    <small>
                      {day.format(new Date(a.createdAt))}
                      {a.orderRef ? ` · ${a.orderRef}` : ""}
                      {a.reason ? ` · ${a.reason}` : ""}
                      {a.staff ? ` · ${a.staff}` : ""}
                    </small>
                  </span>
                  <span data-sign={a.points > 0 ? "plus" : "minus"}>
                    {a.points > 0 ? "+" : "−"}
                    {Math.abs(a.points)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className={styles.empty}>No Kitchen points yet.</p>
      )}
      {rewards.canAdjust ? (
        <div>
          <Button size="sm" variant="default" onClick={() => setOpen(true)}>
            Adjust points
          </Button>
        </div>
      ) : null}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Adjust points"
        description="Add points, or take some away with a minus. The reason is kept with the change."
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              Save
            </Button>
          </>
        }
      >
        {error ? (
          <Notice tone="bad" live>
            {error}
          </Notice>
        ) : null}
        <Field label="Points" hint="e.g. 50 or -20">
          <Input inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} />
        </Field>
        <Field label="Reason" required>
          <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Dialog>
    </Panel>
  );
}
