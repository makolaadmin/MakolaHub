"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Dialog, Field, Input, Panel } from "@makola/ui";
import { adjustRewardPoints } from "@/lib/admin/promotion-actions";
import { useAdminFlash } from "../AdminFlash";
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
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const kitchen = rewards.programs.find((p) => p.divisionCode === "kitchen");
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });

  // Guests do not earn points, so a guest has no points card.
  if (!rewards.hasAccount) return null;

  const n = /^[+-]?\d{1,6}$/.test(points.trim()) ? Number(points.trim()) : 0;
  const ready = n !== 0 && reason.trim() !== "";
  const save = () => {
    if (!ready) return;
    start(async () => {
      const result = await adjustRewardPoints("kitchen", { customerId, points: n, reason });
      if (result.ok) {
        setOpen(false);
        setPoints("");
        setReason("");
        router.refresh();
      } else flash(result.error ?? "Something went wrong.", "bad");
    });
  };

  return (
    <>
      <Panel className={adminStyles.card} title="Points" headingLevel={2}>
        {kitchen ? (
          <>
            <p className={styles.pointsBalance}>
              <strong>{kitchen.balance}</strong> points
              {kitchen.isActive ? null : <small> · rewards are off</small>}
            </p>
            <p className={styles.hint}>
              {kitchen.balance >= kitchen.rewardPoints
                ? "Enough for a reward"
                : `${kitchen.rewardPoints - kitchen.balance} more for a reward`}
              {kitchen.expiresAt ? ` · lapses ${day.format(new Date(kitchen.expiresAt))}` : ""}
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
      </Panel>
      <Dialog
        size="sm"
        open={open}
        onClose={() => setOpen(false)}
        title="Adjust points"
        className={styles.quiet}
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={!ready} pending={pending} pendingLabel="Saving…" onClick={save}>
              Save
            </Button>
          </>
        }
      >
        <div className={styles.contactForm}>
          <Field label="Points" required>
            <Input
              autoComplete="off"
              placeholder="50 or -20"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          </Field>
          <Field label="Reason" required>
            <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      </Dialog>
      {region}
    </>
  );
}
