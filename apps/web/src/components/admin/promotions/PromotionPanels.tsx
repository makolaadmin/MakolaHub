"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Lock, Search, Upload } from "lucide-react";
import { Button, Field, Input, Notice, SegmentedControl, Select, Switch } from "@makola/ui";
import {
  fromLocalInput,
  parseCount,
  parseMoney,
  toLocalInput,
  type Banner,
  type Offer,
  type PromoCode,
  type Promotions,
  type PromotionSide,
  type SavingKind,
} from "@/lib/admin/promotions";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { saveBanner, saveOffer, savePromoCode } from "@/lib/admin/promotion-actions";
import { DateField, TimeField } from "../DateField";
import { PanelSection, SidePanel } from "../SidePanel";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import styles from "./promotions.module.css";

interface PanelProps {
  /** The division it belongs to; null for a new one, whose division is chosen in the panel. */
  side: PromotionSide | null;
  /** The divisions the person may make one for. */
  choices: readonly PromotionSide[];
  /** The list shows both divisions, so the panel says whose this is. */
  both: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Whose it is: fixed once made; for a new one, the first choice until another is picked. */
function useSide(side: PromotionSide | null, choices: readonly PromotionSide[]) {
  const [chosen, choose] = useState(side ?? choices[0]!);
  return { chosen, choose, words: DIVISION_WORDS[chosen.code], promotions: chosen.promotions };
}

/** "Kitchen" under the title of one that exists, where the list has both. */
const sideName = (side: PromotionSide | null, both: boolean) =>
  side && both ? DIVISION_WORDS[side.code].name : undefined;

/** Kitchen or Store, first in a new one's panel; nothing for a person of one division. */
function SideChoice({
  side,
  choices,
  chosen,
  onChange,
}: {
  side: PromotionSide | null;
  choices: readonly PromotionSide[];
  chosen: PromotionSide;
  onChange: (side: PromotionSide) => void;
}) {
  if (side || choices.length < 2) return null;
  return (
    <PanelSection title="Where" quiet>
      <SegmentedControl
        label="Kitchen or Store"
        options={choices.map((c) => ({ value: c.code, label: DIVISION_WORDS[c.code].name }))}
        value={chosen.code}
        onChange={(code) => {
          const next = choices.find((c) => c.code === code);
          if (next && next.code !== chosen.code) onChange(next);
        }}
      />
    </PanelSection>
  );
}

/** "SAVE5 was created for the Store.": with both listed, the message says where it went. */
const createdText = (name: string, chosen: PromotionSide, choices: readonly PromotionSide[]) =>
  `${name} was created${choices.length > 1 ? ` for the ${DIVISION_WORDS[chosen.code].name}` : ""}.`;

/**
 * Problems show under their own field once the person has tried to save, and leave as
 * soon as they are fixed; what the server refuses shows beside the buttons. Neither
 * makes the panel grow.
 */
export function useProblems<K extends string>(problems: Partial<Record<K, string | null | false>>) {
  const [tried, setTried] = useState(false);
  const shown = (key: K): string | undefined => (tried && problems[key]) || undefined;
  /** True when everything is in order; otherwise shows the problems and goes to the first. */
  const check = (): boolean => {
    if (!Object.values(problems).some(Boolean)) return true;
    setTried(true);
    requestAnimationFrame(() => {
      const first = document.querySelector<HTMLElement>(
        "[data-panel-body] [aria-invalid='true'], [data-panel-body] [data-problem]",
      );
      first?.scrollIntoView({ block: "center" });
      if (first?.matches("input, select")) first.focus({ preventScroll: true });
    });
    return false;
  };
  return { shown, check };
}

/** "% off" or "$ off", and how much: percent 1–90, or an amount up to $1,000. */
function useSaving(kind: SavingKind | undefined, value: number | undefined) {
  const [savingKind, setKind] = useState<SavingKind>(kind ?? "percent");
  const [amount, setAmount] = useState(
    value === undefined ? "" : kind === "amount" ? (value / 100).toFixed(2) : String(value),
  );
  const parsed =
    savingKind === "percent" ? (/^\d{1,2}$/.test(amount.trim()) ? Number(amount.trim()) : null) : parseMoney(amount);
  const valid =
    parsed !== null && (savingKind === "percent" ? parsed >= 1 && parsed <= 90 : parsed >= 1 && parsed <= 100000);
  return { savingKind, setKind, amount, setAmount, parsed, valid };
}

function SavingFields({
  saving,
  readOnly,
  error,
}: {
  saving: ReturnType<typeof useSaving>;
  readOnly: boolean;
  error: string | undefined;
}) {
  const percent = saving.savingKind === "percent";
  return (
    <div className={styles.savingRow}>
      <Field label={percent ? "Percent off" : "Amount off"} required error={error}>
        <Input
          inputMode="decimal"
          prefix={percent ? undefined : "$"}
          value={saving.amount}
          readOnly={readOnly}
          placeholder={percent ? "20" : "5.00"}
          onChange={(e) => saving.setAmount(e.target.value)}
        />
      </Field>
      <SegmentedControl
        label="Kind of saving"
        options={[
          { value: "percent" as const, label: "% off" },
          { value: "amount" as const, label: "$ off" },
        ]}
        value={saving.savingKind}
        onChange={(kind) => {
          if (!readOnly) saving.setKind(kind);
        }}
      />
    </div>
  );
}

const savingProblem = (saving: ReturnType<typeof useSaving>) =>
  !saving.valid && (saving.savingKind === "percent" ? "From 1 to 90" : "Up to $1,000, like 5.00");

export function useDates(startsAt: string | null | undefined, endsAt: string | null | undefined) {
  // The fields work in the browser's time; the server gets ISO. The panel
  // only opens in the browser, so the browser's time zone is known here.
  const [starts, setStarts] = useState(() => toLocalInput(startsAt ?? null));
  const [ends, setEnds] = useState(() => toLocalInput(endsAt ?? null));
  const startIso = fromLocalInput(starts);
  const endIso = fromLocalInput(ends);
  const problem = startIso && endIso && Date.parse(endIso) <= Date.parse(startIso) ? "Must be after the start" : null;
  return { starts, setStarts, ends, setEnds, startIso, endIso, problem };
}

export function DateFields({ dates, readOnly }: { dates: ReturnType<typeof useDates>; readOnly: boolean }) {
  return (
    <div className={styles.dateRow}>
      <Field label="Starts" optional>
        <DateAndTime value={dates.starts} onChange={dates.setStarts} readOnly={readOnly} time="00:00" name="Start" />
      </Field>
      <Field label="Ends" optional error={dates.problem ?? undefined}>
        <DateAndTime
          value={dates.ends}
          onChange={dates.setEnds}
          readOnly={readOnly}
          time="23:59"
          name="End"
          min={dates.starts.slice(0, 10) || undefined}
        />
      </Field>
    </div>
  );
}

/** A day and a time of it, as one "2026-12-24T09:00" value; a new day starts with `time`. */
function DateAndTime({
  value,
  onChange,
  readOnly,
  time,
  name,
  min,
}: {
  value: string;
  onChange: (value: string) => void;
  readOnly: boolean;
  time: string;
  name: string;
  min?: string;
}) {
  const [day = "", at = ""] = value.split("T");
  return (
    <span className={styles.dayTime}>
      <DateField
        value={day}
        min={min}
        readOnly={readOnly}
        onChange={(next) => onChange(next ? `${next}T${at || time}` : "")}
      />
      <TimeField
        aria-label={`${name} time`}
        value={at}
        required
        readOnly={readOnly}
        disabled={!day}
        onChange={(next) => onChange(`${day}T${next}`)}
      />
    </span>
  );
}

/** On or off, beside the dates it works with. */
export function OnSwitch({ on, setOn, disabled }: { on: boolean; setOn: (on: boolean) => void; disabled: boolean }) {
  return (
    <Switch
      label="On"
      className={styles.onSwitch}
      checked={on}
      disabled={disabled}
      onChange={(e) => setOn(e.target.checked)}
    />
  );
}

export function Footer({
  canManage,
  pending,
  label,
  error,
  onClose,
  onSave,
}: {
  canManage: boolean;
  pending: boolean;
  label: string;
  /** What the server refused, beside the buttons. */
  error: string | null;
  onClose: () => void;
  onSave: () => void;
}) {
  return canManage ? (
    <>
      <p className={styles.footError} role="alert">
        {error}
      </p>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={onSave}>
        {label}
      </Button>
    </>
  ) : (
    <Button onClick={onClose}>Done</Button>
  );
}

/** A list of checkboxes with a search when it is long (categories or dishes of an offer). */
function PickList({
  label,
  items,
  chosen,
  onChange,
  readOnly,
  error,
}: {
  label: string;
  items: Promotions["categories"];
  chosen: readonly string[];
  onChange: (ids: string[]) => void;
  readOnly: boolean;
  error: string | undefined;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const shown = items.filter((i) => !term || i.name.toLowerCase().includes(term));
  return (
    <fieldset className={styles.pick} disabled={readOnly} data-problem={error ? "" : undefined}>
      <legend className={styles.pickLegend}>
        {label}
        <span className={styles.pickCount}>{error ?? `${chosen.length} chosen`}</span>
      </legend>
      {items.length > 8 ? (
        <label className={styles.pickSearch}>
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder={`Search ${label.toLowerCase()}`}
            aria-label={`Search ${label.toLowerCase()}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      ) : null}
      <div className={styles.pickList}>
        {shown.map((item) => (
          <label key={item.id} className={styles.pickItem}>
            <input
              type="checkbox"
              checked={chosen.includes(item.id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...chosen, item.id] : chosen.filter((id) => id !== item.id))
              }
            />
            {item.name}
          </label>
        ))}
        {shown.length === 0 ? <p className={styles.pickEmpty}>Nothing matches.</p> : null}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Offer
// ---------------------------------------------------------------------------
export function OfferPanel({ offer, side, choices, both, onClose, onSaved }: PanelProps & { offer: Offer | null }) {
  const { chosen, choose, words, promotions } = useSide(side, choices);
  const canManage = promotions.canManage;
  const items = words.items.charAt(0).toUpperCase() + words.items.slice(1);
  const [label, setLabel] = useState(offer?.label ?? "");
  const saving = useSaving(offer?.kind, offer?.value);
  const [appliesTo, setAppliesTo] = useState<Offer["appliesTo"]>(offer?.appliesTo ?? "all");
  const [categoryIds, setCategoryIds] = useState<string[]>([...(offer?.categoryIds ?? [])]);
  const [offeringIds, setOfferingIds] = useState<string[]>([...(offer?.offeringIds ?? [])]);
  const dates = useDates(offer?.startsAt, offer?.endsAt);
  const [on, setOn] = useState(offer?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const problems = useProblems({
    label: !label.trim() && "Enter a name",
    saving: savingProblem(saving),
    dates: dates.problem,
    chosen:
      ((appliesTo === "categories" && categoryIds.length === 0) ||
        (appliesTo === "dishes" && offeringIds.length === 0)) &&
      "Choose at least one",
  });

  const save = () => {
    setError(null);
    if (!problems.check()) return;
    start(async () => {
      const result = await saveOffer(chosen.code, {
        id: offer?.id ?? null,
        label,
        kind: saving.savingKind,
        value: saving.parsed!,
        appliesTo,
        categoryIds,
        offeringIds,
        startsAt: dates.startIso,
        endsAt: dates.endIso,
        isActive: on,
      });
      if (result.ok) onSaved(offer ? `${label.trim()} was saved.` : createdText(label.trim(), chosen, choices));
      else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <SidePanel
      title={offer ? offer.label : "New offer"}
      description={sideName(side, both)}
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        <Footer
          canManage={canManage}
          pending={pending}
          error={error}
          label={offer ? "Save offer" : "Create offer"}
          onClose={onClose}
          onSave={save}
        />
      }
    >
      <SideChoice
        side={side}
        choices={choices}
        chosen={chosen}
        onChange={(next) => {
          // Its categories and products are the other division's.
          choose(next);
          setCategoryIds([]);
          setOfferingIds([]);
        }}
      />
      <PanelSection title="Offer" quiet>
        <div className={styles.fields}>
          <Field label="Name" required error={problems.shown("label")}>
            <Input
              value={label}
              maxLength={40}
              placeholder="Grill night"
              readOnly={!canManage}
              onChange={(e) => setLabel(e.target.value)}
            />
          </Field>
          <SavingFields saving={saving} readOnly={!canManage} error={problems.shown("saving")} />
        </div>
      </PanelSection>
      <PanelSection title="Schedule" aside={<OnSwitch on={on} setOn={setOn} disabled={!canManage} />}>
        <div className={styles.fields}>
          <DateFields dates={dates} readOnly={!canManage} />
        </div>
      </PanelSection>
      {/* Last, because it grows: nothing below it moves. */}
      <PanelSection title="Applies to">
        <div className={styles.fields}>
          <SegmentedControl
            label={`Which ${words.items}`}
            options={[
              { value: "all" as const, label: `All ${words.items}` },
              { value: "categories" as const, label: "Categories" },
              { value: "dishes" as const, label: items },
            ]}
            value={appliesTo}
            onChange={(value) => {
              if (canManage) setAppliesTo(value);
            }}
          />
          {appliesTo === "categories" ? (
            <PickList
              label="Categories"
              items={promotions.categories}
              chosen={categoryIds}
              onChange={setCategoryIds}
              readOnly={!canManage}
              error={problems.shown("chosen")}
            />
          ) : null}
          {appliesTo === "dishes" ? (
            <PickList
              label={items}
              items={promotions.dishes}
              chosen={offeringIds}
              onChange={setOfferingIds}
              readOnly={!canManage}
              error={problems.shown("chosen")}
            />
          ) : null}
        </div>
      </PanelSection>
    </SidePanel>
  );
}

// ---------------------------------------------------------------------------
// Promo code
// ---------------------------------------------------------------------------
export function CodePanel({ code, side, choices, both, onClose, onSaved }: PanelProps & { code: PromoCode | null }) {
  const { chosen, choose, promotions } = useSide(side, choices);
  const canManage = promotions.canManage;
  const locked = code?.locked ?? false;
  const [text, setText] = useState(code?.code ?? "");
  const saving = useSaving(code?.kind, code?.value);
  const [minimum, setMinimum] = useState(code && code.minOrderCents > 0 ? (code.minOrderCents / 100).toFixed(2) : "");
  const [maxUses, setMaxUses] = useState(code?.maxUses == null ? "" : String(code.maxUses));
  // One use per customer unless the manager says otherwise.
  const [perCustomer, setPerCustomer] = useState(
    code ? (code.usesPerCustomer == null ? "" : String(code.usesPerCustomer)) : "1",
  );
  const dates = useDates(code?.startsAt, code?.endsAt);
  const [on, setOn] = useState(code?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const normalized = text.trim().toUpperCase();
  const min = minimum.trim() ? parseMoney(minimum) : 0;
  const max = parseCount(maxUses);
  const per = parseCount(perCustomer);
  const problems = useProblems({
    code: !/^[A-Z0-9]{4,20}$/.test(normalized) && "4 to 20 letters and numbers",
    saving: savingProblem(saving),
    minimum: min === null && "An amount like 20.00",
    maxUses: Number.isNaN(max) && "A whole number",
    perCustomer: Number.isNaN(per) && "A whole number",
    dates: dates.problem,
  });

  const save = () => {
    setError(null);
    if (!problems.check() || min === null) return;
    start(async () => {
      const result = await savePromoCode(chosen.code, {
        id: code?.id ?? null,
        code: normalized,
        kind: saving.savingKind,
        value: saving.parsed!,
        minOrderCents: min,
        maxUses: max,
        usesPerCustomer: per,
        startsAt: dates.startIso,
        endsAt: dates.endIso,
        isActive: on,
      });
      if (result.ok) onSaved(code ? `${normalized} was saved.` : createdText(normalized, chosen, choices));
      else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <SidePanel
      title={code ? code.code : "New promo code"}
      description={sideName(side, both)}
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        <Footer
          canManage={canManage}
          pending={pending}
          error={error}
          label={code ? "Save code" : "Create code"}
          onClose={onClose}
          onSave={save}
        />
      }
    >
      {locked ? (
        <Notice tone="info">
          <Lock size={14} aria-hidden="true" /> Used on {code?.uses} {code?.uses === 1 ? "order" : "orders"}: the code
          and its saving are fixed.
        </Notice>
      ) : null}
      <SideChoice side={side} choices={choices} chosen={chosen} onChange={choose} />
      <PanelSection title="Code" quiet>
        <div className={styles.fields}>
          <Field label="Code" required error={problems.shown("code")}>
            <Input
              className={styles.codeInput}
              value={text}
              maxLength={20}
              placeholder="WELCOME5"
              readOnly={!canManage || locked}
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setText(e.target.value.replace(/\s/g, ""))}
            />
          </Field>
          <SavingFields saving={saving} readOnly={!canManage || locked} error={problems.shown("saving")} />
        </div>
      </PanelSection>
      <PanelSection title="Limits">
        <div className={styles.fields}>
          <div className={styles.limitRow}>
            <Field label="Minimum order" error={problems.shown("minimum")}>
              <Input
                inputMode="decimal"
                placeholder="None"
                value={minimum}
                readOnly={!canManage}
                onChange={(e) => setMinimum(e.target.value)}
              />
            </Field>

            <Field label="Total uses" error={problems.shown("maxUses")}>
              <Input
                inputMode="numeric"
                placeholder="No limit"
                value={maxUses}
                readOnly={!canManage}
                onChange={(e) => setMaxUses(e.target.value)}
              />
            </Field>
            <Field label="Per customer" error={problems.shown("perCustomer")}>
              <Input
                inputMode="numeric"
                placeholder="No limit"
                value={perCustomer}
                readOnly={!canManage}
                onChange={(e) => setPerCustomer(e.target.value)}
              />
            </Field>
          </div>
        </div>
      </PanelSection>
      <PanelSection title="Schedule" aside={<OnSwitch on={on} setOn={setOn} disabled={!canManage} />}>
        <div className={styles.fields}>
          <DateFields dates={dates} readOnly={!canManage} />
        </div>
      </PanelSection>
    </SidePanel>
  );
}

// ---------------------------------------------------------------------------
// Banner
// ---------------------------------------------------------------------------
export function BannerPanel({ banner, side, choices, both, onClose, onSaved }: PanelProps & { banner: Banner | null }) {
  const { chosen, choose, words, promotions } = useSide(side, choices);
  const canManage = promotions.canManage;
  const [title, setTitle] = useState(banner?.title ?? "");
  const [body, setBody] = useState(banner?.body ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [linkKind, setLinkKind] = useState<Banner["linkKind"]>(banner?.linkKind ?? "none");
  const [dishId, setDishId] = useState(banner?.linkOfferingId ?? "");
  const [categoryId, setCategoryId] = useState(banner?.linkCategoryId ?? "");
  const [buttonLabel, setButtonLabel] = useState(banner?.buttonLabel ?? "");
  const dates = useDates(banner?.startsAt, banner?.endsAt);
  const [on, setOn] = useState(banner?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const problems = useProblems({
    title: !title.trim() && "Enter a headline",
    dates: dates.problem,
    link:
      ((linkKind === "dish" && !dishId) || (linkKind === "category" && !categoryId)) &&
      (linkKind === "dish" ? `Choose a ${words.item}` : "Choose a category"),
    buttonLabel: linkKind !== "none" && !buttonLabel.trim() && "Enter a label",
  });

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const shownPhoto = preview ?? (removePhoto ? null : (banner?.imageUrl ?? null));

  const save = () => {
    setError(null);
    if (!problems.check()) return;
    const form = new FormData();
    if (banner) form.set("id", banner.id);
    form.set("title", title);
    form.set("body", body);
    if (photo) form.set("photo", photo);
    if (removePhoto) form.set("removePhoto", "1");
    form.set("linkKind", linkKind);
    form.set("linkOfferingId", dishId);
    form.set("linkCategoryId", categoryId);
    form.set("buttonLabel", buttonLabel);
    form.set("startsAt", dates.startIso ?? "");
    form.set("endsAt", dates.endIso ?? "");
    form.set("isActive", on ? "1" : "");
    start(async () => {
      const fitted = await fitPhotos(form, "banner");
      if (!fitted) return setError(PICTURE_UNREADABLE);
      const result = await saveBanner(chosen.code, fitted);
      if (result.ok) onSaved(banner ? `${title.trim()} was saved.` : createdText(title.trim(), chosen, choices));
      else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <SidePanel
      title={banner ? banner.title : "New banner"}
      description={sideName(side, both)}
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        <Footer
          canManage={canManage}
          pending={pending}
          error={error}
          label={banner ? "Save banner" : "Create banner"}
          onClose={onClose}
          onSave={save}
        />
      }
    >
      <SideChoice
        side={side}
        choices={choices}
        chosen={chosen}
        onChange={(next) => {
          // What its button opens is the other division's.
          choose(next);
          setDishId("");
          setCategoryId("");
        }}
      />
      <div className={styles.previewBlock}>
        {/* What customers will see, at the menu's shape. */}
        {/* A block frame keeps the panel's grid row as tall as the preview (aspect-ratio in a grid row). */}
        <div className={styles.previewFrame} aria-hidden="true">
          <div className={styles.preview} data-photo={shownPhoto ? "" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {shownPhoto ? <img src={shownPhoto} alt="" /> : null}
            <span className={styles.previewCopy}>
              <strong>{title.trim() || "Headline"}</strong>
              {body.trim() ? <span>{body.trim()}</span> : null}
              {linkKind !== "none" && buttonLabel.trim() ? <em>{buttonLabel.trim()}</em> : null}
            </span>
          </div>
        </div>
        {canManage ? (
          <div className={styles.photoRow}>
            <label className={styles.upload}>
              <Upload aria-hidden="true" />
              {shownPhoto ? "Replace photo" : "Add a photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  setPhoto(e.target.files?.[0] ?? null);
                  setRemovePhoto(false);
                }}
              />
            </label>
            {shownPhoto ? (
              <button
                type="button"
                className={styles.removePhoto}
                onClick={() => {
                  setPhoto(null);
                  setRemovePhoto(true);
                }}
              >
                Remove photo
              </button>
            ) : null}
            <span className={styles.photoHint}>Wide, at least 800 × 250</span>
          </div>
        ) : null}
      </div>
      <PanelSection title="Banner" quiet>
        <div className={styles.fields}>
          <Field label="Headline" required error={problems.shown("title")}>
            <Input value={title} maxLength={60} readOnly={!canManage} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Text" optional>
            <Input value={body} maxLength={140} readOnly={!canManage} onChange={(e) => setBody(e.target.value)} />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Schedule" aside={<OnSwitch on={on} setOn={setOn} disabled={!canManage} />}>
        <div className={styles.fields}>
          <DateFields dates={dates} readOnly={!canManage} />
        </div>
      </PanelSection>
      {/* Last, because it grows: nothing below it moves. */}
      <PanelSection title="Button">
        <div className={styles.fields}>
          <SegmentedControl
            label="What the button opens"
            options={[
              { value: "none" as const, label: "No button" },
              { value: "dish" as const, label: `A ${words.item}` },
              { value: "category" as const, label: "A category" },
            ]}
            value={linkKind}
            onChange={(value) => {
              if (canManage) setLinkKind(value);
            }}
          />
          {linkKind !== "none" ? (
            <div className={styles.dateRow}>
              {linkKind === "dish" ? (
                <Field label={words.item === "dish" ? "Dish" : "Product"} required error={problems.shown("link")}>
                  <Select value={dishId} disabled={!canManage} onChange={(e) => setDishId(e.target.value)}>
                    <option value="">Choose a {words.item}</option>
                    {promotions.dishes.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              {linkKind === "category" ? (
                <Field label="Category" required error={problems.shown("link")}>
                  <Select value={categoryId} disabled={!canManage} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">Choose a category</option>
                    {promotions.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <Field label="Button label" required error={problems.shown("buttonLabel")}>
                <Input
                  value={buttonLabel}
                  maxLength={24}
                  placeholder="Order now"
                  readOnly={!canManage}
                  onChange={(e) => setButtonLabel(e.target.value)}
                />
              </Field>
            </div>
          ) : null}
        </div>
      </PanelSection>
    </SidePanel>
  );
}
