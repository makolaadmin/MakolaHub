"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Gift } from "lucide-react";
import { Button, Field, Input, Switch } from "@makola/ui";
import { formatMoney, parseMoney, type RewardProgram } from "@/lib/admin/promotions";
import { saveRewardProgram } from "@/lib/admin/promotion-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import styles from "./promotions.module.css";

/**
 * Rewards (M3.5, ADR-079, ADR-135): points to money off, one programme for the whole
 * business. Signed-in customers earn points on what they pay at the Kitchen and the Store
 * once the order is handed over, one balance for both, and spend a set number of
 * points for a set amount off at checkout or the till. Points lapse after 12 months
 * without an order. Four settings and one line that says what they give; a problem shows
 * under its own field, and nothing on the card moves (owner request, 2026-12-22).
 */
export function RewardsSettings({ program }: { program: RewardProgram }) {
  const { canManage } = program;
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [on, setOn] = useState(program.isActive);
  const [rate, setRate] = useState(String(program.pointsPerDollar));
  const [points, setPoints] = useState(String(program.rewardPoints));
  const [value, setValue] = useState((program.rewardValueCents / 100).toFixed(2));
  const [pending, start] = useTransition();

  const rateN = /^\d{1,3}$/.test(rate.trim()) ? Number(rate) : Number.NaN;
  const pointsN = /^\d{1,6}$/.test(points.trim()) ? Number(points) : Number.NaN;
  const valueC = parseMoney(value);
  const problems = {
    rate: rateN >= 1 && rateN <= 100 ? undefined : "From 1 to 100",
    points: pointsN >= 10 && pointsN <= 100000 ? undefined : "From 10 to 100,000",
    value: valueC !== null && valueC >= 50 && valueC <= 100000 ? undefined : "From $0.50 to $1,000",
  };
  const valid = !problems.rate && !problems.points && !problems.value;
  const changed =
    on !== program.isActive ||
    rateN !== program.pointsPerDollar ||
    pointsN !== program.rewardPoints ||
    valueC !== program.rewardValueCents;
  // How much a customer spends for one reward: what the programme gives back.
  const spend = valid ? (pointsN / rateN) * 100 : 0;

  const save = () => {
    if (!valid) return;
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
      } else flash(result.error ?? "Something went wrong.", "bad");
    });
  };

  return (
    <>
      <header className={`${adminStyles.productsHead} ${styles.head}`}>
        <h1 className={adminStyles.productsTitle}>Rewards</h1>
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
        <Switch label="Rewards on" checked={on} disabled={!canManage} onChange={(e) => setOn(e.target.checked)} />
        <div className={styles.rewardFields}>
          <Field label="Points per $1" error={problems.rate}>
            <Input inputMode="numeric" value={rate} readOnly={!canManage} onChange={(e) => setRate(e.target.value)} />
          </Field>
          <Field label="Points for a reward" error={problems.points}>
            <Input
              inputMode="numeric"
              value={points}
              readOnly={!canManage}
              onChange={(e) => setPoints(e.target.value)}
            />
          </Field>
          <Field label="Reward" error={problems.value}>
            <Input
              prefix="$"
              inputMode="decimal"
              value={value}
              readOnly={!canManage}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
        </div>
        <p className={styles.rewardSummary}>
          <Gift aria-hidden="true" />
          {valid ? (
            <>
              <span>
                Spend {formatMoney(Math.round(spend))}, get {formatMoney(valueC!)} off
              </span>
              <span className={styles.rewardBack}>{((valueC! / spend) * 100).toFixed(1)}% back</span>
            </>
          ) : (
            "—"
          )}
        </p>
        <div className={styles.rewardFoot}>
          <dl className={styles.rewardStats}>
            <div>
              <dt>Members</dt>
              <dd>{program.members.toLocaleString("en-US")}</dd>
            </div>
            <div>
              <dt>Points held</dt>
              <dd>{program.pointsOut.toLocaleString("en-US")}</dd>
            </div>
          </dl>
          {canManage ? (
            <Button
              variant="primary"
              pending={pending}
              pendingLabel="Saving…"
              disabled={!changed || !valid}
              onClick={save}
            >
              Save
            </Button>
          ) : null}
        </div>
      </section>
      {region}
    </>
  );
}
