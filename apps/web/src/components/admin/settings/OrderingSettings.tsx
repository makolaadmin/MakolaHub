"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Pause, Plus, X } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Badge, Button, Field, IconButton, Input, Menu, Notice, OptionTile, Switch } from "@makola/ui";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import adminStyles from "@/components/admin/admin.module.css";
import {
  deliveryForm,
  deliveryPayload,
  orderingInput,
  orderingProblem,
  type DeliveryForm,
  type OrderingInput,
  type OutletSettings,
  type PosMethod,
} from "@/lib/admin/outlet-settings";
import {
  pauseOnline,
  resumeOnline,
  saveAutoAccept,
  saveCardPayments,
  saveDelivery,
  saveOrdering,
  saveTillRegistration,
} from "@/lib/admin/outlet-settings-actions";
import { DivisionTabs } from "../DivisionTabs";
import { useDivision } from "../useDivision";
import styles from "./settings.module.css";

/**
 * Admin → Ordering (M3.1, ADR-066; ADR-033): pause online orders (FR-S-06), where the
 * division sells, timing, and payment and handover. Pausing applies at once; the rest
 * waits for Save changes. View only without settings.edit; staff still pause and
 * reopen online orders (orders.pause_online, ADR-069). Delivery fees by distance are set
 * here too (ADR-070); delivery itself stays off. Card payment (ADR-074) turns Pay now
 * on at checkout; it can only be turned on while Stripe is set up on the server.
 */

const PAUSES: readonly { label: string; minutes: number | null }[] = [
  { label: "15 minutes", minutes: 15 },
  { label: "30 minutes", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "2 hours", minutes: 120 },
  { label: "Until I reopen", minutes: null },
];

type Numbers = Record<
  | "prepMinutesMin"
  | "prepMinutesMax"
  | "lastOrderCutoffMinutes"
  | "customerCancelWindowMinutes"
  | "collectionDeadlineMinutes",
  string
>;

const numbersOf = (s: OrderingInput): Numbers => ({
  prepMinutesMin: String(s.prepMinutesMin),
  prepMinutesMax: String(s.prepMinutesMax),
  lastOrderCutoffMinutes: String(s.lastOrderCutoffMinutes),
  customerCancelWindowMinutes: String(s.customerCancelWindowMinutes),
  collectionDeadlineMinutes: String(s.collectionDeadlineMinutes),
});

export function OrderingSettings({
  divisions,
  settings,
  stripe,
}: {
  /** The divisions whose settings the person sees; with two, Kitchen and Store tabs (ADR-093). */
  divisions: readonly DivisionCode[];
  settings: OutletSettings;
  /** The server's Stripe mode, or null when Stripe is not set up there. */
  stripe: "test" | "live" | null;
}) {
  const router = useRouter();
  const { code, words } = useDivision();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const [baseline, setBaseline] = useState(() => orderingInput(settings));
  const [flags, setFlags] = useState(baseline);
  const [numbers, setNumbers] = useState<Numbers>(() => numbersOf(baseline));
  const edit = settings.can_edit;
  const [deliveryBase, setDeliveryBase] = useState(() => deliveryForm(settings.delivery));
  const [delivery, setDelivery] = useState<DeliveryForm>(deliveryBase);
  const deliveryDirty = JSON.stringify(delivery) !== JSON.stringify(deliveryBase);
  const deliveryResult = deliveryPayload(delivery);
  const deliveryProblem = "problem" in deliveryResult ? deliveryResult.problem : null;
  const [cardBase, setCardBase] = useState(() => ({
    enabled: settings.card_payments_enabled,
    minutes: String(settings.card_payment_minutes),
  }));
  const [card, setCard] = useState(cardBase);
  const cardDirty = JSON.stringify(card) !== JSON.stringify(cardBase);
  const cardMinutes = Number(card.minutes);
  const cardProblem =
    card.minutes.trim() === "" || !Number.isInteger(cardMinutes) || cardMinutes < 10 || cardMinutes > 120
      ? "Time to pay must be 10–120 minutes."
      : card.enabled && !cardBase.enabled && stripe === null
        ? "Stripe is not set up on the server, so card payment cannot be turned on."
        : null;
  const [acceptBase, setAcceptBase] = useState(() => ({
    online: settings.auto_accept_online,
    pos: settings.auto_accept_pos,
  }));
  const [accept, setAccept] = useState(acceptBase);
  const acceptDirty = accept.online !== acceptBase.online || accept.pos !== acceptBase.pos;
  const [tillBase, setTillBase] = useState(settings.require_registered_pos_terminal);
  const [tillOnly, setTillOnly] = useState(tillBase);
  const tillDirty = tillOnly !== tillBase;
  const setTier = (i: number, key: "miles" | "fee", value: string) =>
    setDelivery((d) => ({ ...d, tiers: d.tiers.map((t, j) => (j === i ? { ...t, [key]: value } : t)) }));

  const input: OrderingInput = {
    ...flags,
    allowedPosMethods: [...flags.allowedPosMethods].sort(),
    prepMinutesMin: Number(numbers.prepMinutesMin),
    prepMinutesMax: Number(numbers.prepMinutesMax),
    lastOrderCutoffMinutes: Number(numbers.lastOrderCutoffMinutes),
    customerCancelWindowMinutes: Number(numbers.customerCancelWindowMinutes),
    collectionDeadlineMinutes: Number(numbers.collectionDeadlineMinutes),
  };
  const anyBlank = Object.values(numbers).some((v) => v.trim() === "");
  const problem = anyBlank ? "Fill in every number." : orderingProblem(input);
  const orderingDirty = JSON.stringify(input) !== JSON.stringify(baseline);
  const dirty = orderingDirty || deliveryDirty || cardDirty || acceptDirty || tillDirty;
  const blocked =
    (orderingDirty && problem !== null) ||
    (deliveryDirty && deliveryProblem !== null) ||
    (cardDirty && cardProblem !== null);

  const set = <K extends keyof OrderingInput>(key: K, value: OrderingInput[K]) =>
    setFlags((prev) => ({ ...prev, [key]: value }));
  const num = (key: keyof Numbers) => ({
    type: "number" as const,
    inputMode: "numeric" as const,
    value: numbers[key],
    disabled: !edit,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNumbers((prev) => ({ ...prev, [key]: e.target.value })),
  });
  const toggleMethod = (m: PosMethod) =>
    set(
      "allowedPosMethods",
      flags.allowedPosMethods.includes(m)
        ? flags.allowedPosMethods.filter((x) => x !== m)
        : [...flags.allowedPosMethods, m],
    );

  const save = () =>
    start(async () => {
      if (orderingDirty) {
        const result = await saveOrdering(settings.division_location_id, input);
        if (!result.ok) return flash(result.error ?? "Something went wrong.", "bad");
        setBaseline(input);
      }
      if (deliveryDirty && "payload" in deliveryResult) {
        const result = await saveDelivery(settings.division_location_id, deliveryResult.payload);
        if (!result.ok) return flash(result.error ?? "Something went wrong.", "bad");
        setDeliveryBase(delivery);
      }
      if (cardDirty) {
        const result = await saveCardPayments(settings.division_location_id, card.enabled, cardMinutes);
        if (!result.ok) return flash(result.error ?? "Something went wrong.", "bad");
        setCardBase(card);
      }
      if (acceptDirty) {
        const result = await saveAutoAccept(settings.division_location_id, accept.online, accept.pos);
        if (!result.ok) return flash(result.error ?? "Something went wrong.", "bad");
        setAcceptBase(accept);
      }
      if (tillDirty) {
        const result = await saveTillRegistration(settings.location_id, tillOnly);
        if (!result.ok) return flash(result.error ?? "Something went wrong.", "bad");
        setTillBase(tillOnly);
      }
      flash("Ordering settings saved.");
      router.refresh();
    });

  const act = (work: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const result = await work();
      if (!result.ok) return flash(result.error ?? "Something went wrong.", "bad");
      flash(done);
      router.refresh();
    });

  const clock = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { timeZone: settings.timezone, hour: "numeric", minute: "2-digit" }).format(
      new Date(iso),
    );
  const online = settings.online_ordering_enabled;
  const state = !online
    ? { tone: undefined, title: "Online ordering is off", line: null }
    : settings.paused
      ? {
          tone: "warn" as const,
          title: settings.paused_until ? `Paused until ${clock(settings.paused_until)}` : "Paused until you reopen",
          line: "The till keeps selling.",
        }
      : settings.taking_orders_now
        ? { tone: "good" as const, title: "Taking online orders", line: null }
        : { tone: undefined, title: "Closed now", line: "Customers can order for later." };

  return (
    <div className={`${styles.page} ${styles.wide}`}>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Ordering</h1>
        {edit ? (
          <Button variant="primary" disabled={!dirty || blocked} pending={pending} onClick={save}>
            Save changes
          </Button>
        ) : null}
      </header>
      <DivisionTabs divisions={divisions} page="ordering" unsaved={dirty} />

      {!edit ? (
        <Notice tone="info">{settings.can_pause ? "View only. You can pause online orders." : "View only."}</Notice>
      ) : null}

      <section className={styles.card} aria-label="Online orders now">
        <div className={styles.pause}>
          <div className={styles.pauseState}>
            <b>
              <span className={styles.dot} data-tone={state.tone} aria-hidden="true" />
              {state.title}
            </b>
            {state.line ? <span className={styles.hint}>{state.line}</span> : null}
          </div>
          {settings.can_pause && online ? (
            settings.paused ? (
              <Button
                pending={pending}
                onClick={() => act(() => resumeOnline(settings.division_location_id), "Online orders reopened.")}
              >
                Reopen now
              </Button>
            ) : (
              <Menu
                label="Pause online orders"
                trigger={
                  <>
                    <Pause size={16} aria-hidden="true" /> Pause online orders{" "}
                    <ChevronDown size={14} aria-hidden="true" />
                  </>
                }
                items={PAUSES.map((p) => ({
                  label: p.label,
                  onSelect: () =>
                    act(
                      () => pauseOnline(settings.division_location_id, p.minutes),
                      p.minutes === null
                        ? "Online orders paused until you reopen."
                        : `Online orders paused for ${p.label}.`,
                    ),
                }))}
              />
            )
          ) : null}
        </div>
      </section>

      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.card} aria-labelledby="sells-title">
            <div className={styles.cardHead}>
              <h2 id="sells-title">Where the {words.name} sells</h2>
            </div>
            <div className={styles.block}>
              <Switch
                label="Online ordering"
                checked={flags.onlineOrderingEnabled}
                disabled={!edit}
                onChange={(e) => set("onlineOrderingEnabled", e.target.checked)}
              />
              {flags.onlineOrderingEnabled ? (
                <Switch
                  label="Guest checkout"
                  checked={flags.allowGuestCheckout}
                  disabled={!edit}
                  onChange={(e) => set("allowGuestCheckout", e.target.checked)}
                />
              ) : null}
              <Switch
                label="POS"
                checked={flags.posEnabled}
                disabled={!edit}
                onChange={(e) => set("posEnabled", e.target.checked)}
              />
            </div>
          </section>

          <section className={styles.card} aria-labelledby="accept-title">
            <div className={styles.cardHead}>
              <h2 id="accept-title">Accepting orders</h2>
            </div>
            <div className={styles.block}>
              <Switch
                label="Accept online orders automatically"
                checked={accept.online}
                disabled={!edit}
                onChange={(e) => setAccept((a) => ({ ...a, online: e.target.checked }))}
              />
              <Switch
                label="Accept POS orders automatically"
                checked={accept.pos}
                disabled={!edit}
                onChange={(e) => setAccept((a) => ({ ...a, pos: e.target.checked }))}
              />
              <p className={styles.hint}>Otherwise new orders wait in Pending until the {words.name} accepts them.</p>
            </div>
          </section>

          <section className={styles.card} aria-labelledby="timing-title">
            <div className={styles.cardHead}>
              <h2 id="timing-title">Timing</h2>
            </div>
            <div className={styles.block}>
              <div className={styles.numbers}>
                <Field label="Prep from (min)">
                  <Input min={0} max={1440} {...num("prepMinutesMin")} />
                </Field>
                <Field label="Prep to (min)">
                  <Input min={1} max={1440} {...num("prepMinutesMax")} />
                </Field>
              </div>
            </div>
            <div className={styles.block}>
              <div className={styles.numbers}>
                <Field label="Last orders (min before closing)">
                  <Input min={0} max={240} {...num("lastOrderCutoffMinutes")} />
                </Field>
                <Field label="Cancel window (min)">
                  <Input min={0} max={120} {...num("customerCancelWindowMinutes")} />
                </Field>
                <Field label="Ready orders wait (min)">
                  <Input min={15} max={1440} {...num("collectionDeadlineMinutes")} />
                </Field>
              </div>
            </div>
          </section>
          <section className={styles.card} aria-labelledby="delivery-title">
            <div className={styles.cardHead}>
              <h2 id="delivery-title">Delivery</h2>
              <Badge>Off</Badge>
            </div>
            <div className={styles.block}>
              <Field label={`${words.name} location`}>
                <Input
                  value={delivery.point}
                  placeholder="Latitude, longitude"
                  disabled={!edit}
                  onChange={(e) => setDelivery((d) => ({ ...d, point: e.target.value }))}
                />
              </Field>
            </div>
            <div className={styles.block}>
              {delivery.tiers.length === 0 ? null : (
                <div className={styles.tiers}>
                  {delivery.tiers.map((t, i) => (
                    <div key={i} className={styles.tier}>
                      <span>Up to</span>
                      <Input
                        className={styles.tierInput}
                        inputMode="decimal"
                        aria-label={`Distance ${i + 1}, miles`}
                        value={t.miles}
                        disabled={!edit}
                        onChange={(e) => setTier(i, "miles", e.target.value)}
                      />
                      <span>mi, $</span>
                      <Input
                        className={styles.tierInput}
                        inputMode="decimal"
                        aria-label={`Distance ${i + 1}, fee in dollars`}
                        value={t.fee}
                        disabled={!edit}
                        onChange={(e) => setTier(i, "fee", e.target.value)}
                      />
                      {edit ? (
                        <IconButton
                          label={`Remove distance ${i + 1}`}
                          icon={<X size={16} aria-hidden="true" />}
                          onClick={() => setDelivery((d) => ({ ...d, tiers: d.tiers.filter((_, j) => j !== i) }))}
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
              {edit && delivery.tiers.length < 10 ? (
                <div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDelivery((d) => ({ ...d, tiers: [...d.tiers, { miles: "", fee: "" }] }))}
                  >
                    <Plus size={14} aria-hidden="true" /> Add a distance
                  </Button>
                </div>
              ) : null}
            </div>
            <div className={styles.block}>
              <div className={styles.pair}>
                <Field label="Minimum order ($)">
                  <Input
                    inputMode="decimal"
                    value={delivery.minimum}
                    disabled={!edit}
                    onChange={(e) => setDelivery((d) => ({ ...d, minimum: e.target.value }))}
                  />
                </Field>
                <Field label="Free from ($)">
                  <Input
                    inputMode="decimal"
                    value={delivery.freeFrom}
                    placeholder="Never"
                    disabled={!edit}
                    onChange={(e) => setDelivery((d) => ({ ...d, freeFrom: e.target.value }))}
                  />
                </Field>
              </div>
            </div>
          </section>
        </div>

        <aside className={styles.aside} aria-label="Payment and handover">
          <section className={styles.card} aria-labelledby="handover-title">
            <div className={styles.cardHead}>
              <h2 id="handover-title">Payment and handover</h2>
            </div>
            <div className={styles.block}>
              <Switch
                label="Payment before handover"
                checked={flags.requirePaymentBeforeHandover}
                disabled={!edit}
                onChange={(e) => set("requirePaymentBeforeHandover", e.target.checked)}
              />
              <fieldset className={styles.till}>
                <legend>
                  At the till
                  {flags.allowedPosMethods.length ? null : <span className={styles.error}>Choose at least one</span>}
                </legend>
                <div className={styles.tillOptions}>
                  <OptionTile
                    type="checkbox"
                    label="Pickup"
                    checked={flags.allowedPosMethods.includes("pickup")}
                    disabled={!edit}
                    onChange={() => toggleMethod("pickup")}
                  />
                  <OptionTile
                    type="checkbox"
                    label="Counter"
                    checked={flags.allowedPosMethods.includes("counter_handover")}
                    disabled={!edit}
                    onChange={() => toggleMethod("counter_handover")}
                  />
                </div>
              </fieldset>
              <Switch
                label="Registered tills only"
                checked={tillOnly}
                disabled={!settings.can_edit_location}
                onChange={(e) => setTillOnly(e.target.checked)}
              />
              <p className={styles.hint}>
                {tillOnly
                  ? "Only tills paired in Admin → Devices can take orders."
                  : "Any signed-in cashier's device can take orders."}{" "}
                Shared with the {code === "store" ? "Kitchen" : "Store"}.
              </p>
            </div>
          </section>

          <section className={styles.card} aria-labelledby="card-title">
            <div className={styles.cardHead}>
              <h2 id="card-title">Card payment</h2>
              {stripe === "test" ? (
                <Badge tone="info">Test mode</Badge>
              ) : stripe === "live" ? (
                <Badge tone="good">Live</Badge>
              ) : (
                <Badge>Not set up</Badge>
              )}
            </div>
            <div className={styles.block}>
              <Switch
                label="Pay now at checkout"
                checked={card.enabled}
                disabled={!edit || (stripe === null && !card.enabled)}
                onChange={(e) => setCard((c) => ({ ...c, enabled: e.target.checked }))}
              />
              <Field label="Time to pay (min)" hint="Unpaid orders are then cancelled.">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={10}
                  max={120}
                  value={card.minutes}
                  disabled={!edit}
                  onChange={(e) => setCard((c) => ({ ...c, minutes: e.target.value }))}
                />
              </Field>
              <p className={styles.hint}>
                {stripe === null
                  ? "Stripe is not set up on the server. Pay at pickup stays the only choice."
                  : "Pay at pickup stays available and is the default."}
              </p>
            </div>
          </section>
        </aside>
      </div>

      {(orderingDirty && problem) || (deliveryDirty && deliveryProblem) || (cardDirty && cardProblem) ? (
        <p className={styles.error} role="alert">
          {orderingDirty && problem ? problem : deliveryDirty && deliveryProblem ? deliveryProblem : cardProblem}
        </p>
      ) : null}
      {region}
    </div>
  );
}
