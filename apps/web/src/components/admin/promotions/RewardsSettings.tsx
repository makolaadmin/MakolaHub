"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Gift } from "lucide-react";
import { Button, Field, Input, Notice, Switch } from "@makola/ui";
import { formatMoney, parseMoney, type RewardProgram } from "@/lib/admin/promotions";
import { saveRewardProgram } from "@/lib/admin/promotion-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import styles from "./promotions.module.css";

/**
 * Rewards (M3.5, ADR-079): points to money off. Signed-in customers earn points on
 * what they pay for dishes once the order is handed over, and spend a set number of
 * points for a set amount off at checkout or the till. Points lapse after 12 months
 * without an order. Four settings, one sentence that says what they mean.
 */
export function RewardsSettings({ program, canManage }: { program: RewardProgram; canManage: boolean }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [on, setOn] = useState(program.isActive);
  const [rate, setRate] = useState(String(program.pointsPerDollar));
  const [points, setPoints] = useState(String(program.rewardPoints));
  const [value, setValue] = useState((program.rewardValueCents / 100).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const rateN = /^\d{1,3}$/.test(rate.trim()) ? Number(rate) : Number.NaN;
  const pointsN = /^\d{1,6}$/.test(points.trim()) ? Number(points) : Number.NaN;
  const valueC = parseMoney(value);
  const valid =
    rateN >= 1 &&
    rateN <= 100 &&
    pointsN >= 10 &&
    pointsN <= 100000 &&
    valueC !== null &&
    valueC >= 50 &&
    valueC <= 100000;
  const changed =
    on !== program.isActive ||
    rateN !== program.pointsPerDollar ||
    pointsN !== program.rewardPoints ||
    valueC !== program.rewardValueCents;
  // How much a customer spends for one reward: what the programme gives back.
  const spend = valid ? (pointsN / rateN) * 100 : 0;

  const save = () => {
    if (!valid)
      return setError("Earn 1–100 points per $1; a reward costs 10–100,000 points and takes $0.50–$1,000 off.");
    setError(null);
    start(async () => {
      const result = await saveRewardProgram({
        isActive: on,
        pointsPerDollar: rateN,
        rewardPoints: pointsN,
        rewardValueCents: valueC!,
      });
      if (result.ok) {
        flash(on ? "Rewards are saved and on." : "Rewards are saved and off.");
        router.refresh();
      } else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <>
      <header className={adminStyles.productsHead}>
        <div>
          <h1 className={adminStyles.productsTitle}>Rewards</h1>
          <p className={adminStyles.productsCount}>Points for customers with an account, online and at the till.</p>
        </div>
        {canManage ? null : (
          <span className={adminStyles.viewOnly}>
            <Eye aria-hidden="true" /> View only
          </span>
        )}
      </header>

      <section className={`${adminStyles.productsCard} ${styles.rewards}`} aria-labelledby="rewards-title">
        <h2 id="rewards-title" className="sr-only">
          Rewards settings
        </h2>
        {error ? (
          <Notice tone="bad" live>
            {error}
          </Notice>
        ) : null}
        <Switch
          label="Rewards on"
          hint={on ? "Customers earn and use points." : "Off: no one earns or uses points. Balances are kept."}
          checked={on}
          disabled={!canManage}
          onChange={(e) => setOn(e.target.checked)}
        />
        <div className={styles.rewardFields}>
          <Field label="Points per $1" hint="On what dishes cost after savings.">
            <Input inputMode="numeric" value={rate} readOnly={!canManage} onChange={(e) => setRate(e.target.value)} />
          </Field>
          <Field label="Points for a reward">
            <Input
              inputMode="numeric"
              value={points}
              readOnly={!canManage}
              onChange={(e) => setPoints(e.target.value)}
            />
          </Field>
          <Field label="Reward" hint="Taken off the order.">
            <Input inputMode="decimal" value={value} readOnly={!canManage} onChange={(e) => setValue(e.target.value)} />
          </Field>
        </div>
        <p className={styles.rewardSentence}>
          <Gift aria-hidden="true" />
          {valid ? (
            <span>
              Customers earn {rateN} {rateN === 1 ? "point" : "points"} per $1 when they pick up. {pointsN} points take{" "}
              {formatMoney(valueC!)} off one order (about {formatMoney(Math.round(spend))} of food for{" "}
              {formatMoney(valueC!)}, {((valueC! / spend) * 100).toFixed(1)}% back). A reward can be used with offers
              but not with a promo code. Points lapse after 12 months without an order.
            </span>
          ) : (
            <span>Fill in the three numbers to see what customers get.</span>
          )}
        </p>
        <dl className={styles.rewardStats}>
          <div>
            <dt>Customers in rewards</dt>
            <dd>{program.members}</dd>
          </div>
          <div>
            <dt>Points held</dt>
            <dd>{program.pointsOut}</dd>
          </div>
        </dl>
        {canManage ? (
          <div className={styles.rewardActions}>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" disabled={!changed} onClick={save}>
              Save rewards
            </Button>
          </div>
        ) : null}
      </section>
      {region}
    </>
  );
}
