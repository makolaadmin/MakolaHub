"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Lock, Percent, DollarSign, Search, Upload } from "lucide-react";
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
  type SavingKind,
} from "@/lib/admin/promotions";
import { saveBanner, saveOffer, savePromoCode } from "@/lib/admin/promotion-actions";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./promotions.module.css";

interface PanelProps {
  onClose: () => void;
  onSaved: (message: string) => void;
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

function SavingFields({ saving, readOnly }: { saving: ReturnType<typeof useSaving>; readOnly: boolean }) {
  return (
    <div className={styles.savingRow}>
      <SegmentedControl
        label="Kind of saving"
        options={[
          { value: "percent" as const, label: "% off", icon: <Percent /> },
          { value: "amount" as const, label: "$ off", icon: <DollarSign /> },
        ]}
        value={saving.savingKind}
        onChange={(kind) => {
          if (!readOnly) saving.setKind(kind);
        }}
      />
      <Field label={saving.savingKind === "percent" ? "Percent off" : "Amount off"} required>
        <Input
          inputMode="decimal"
          value={saving.amount}
          readOnly={readOnly}
          placeholder={saving.savingKind === "percent" ? "e.g. 20" : "e.g. 5.00"}
          onChange={(e) => saving.setAmount(e.target.value)}
        />
      </Field>
    </div>
  );
}

function useDates(startsAt: string | null | undefined, endsAt: string | null | undefined) {
  // datetime-local inputs work in the browser's time; the server gets ISO. The panel
  // only opens in the browser, so the browser's time zone is known here.
  const [starts, setStarts] = useState(() => toLocalInput(startsAt ?? null));
  const [ends, setEnds] = useState(() => toLocalInput(endsAt ?? null));
  const startIso = fromLocalInput(starts);
  const endIso = fromLocalInput(ends);
  const problem =
    startIso && endIso && Date.parse(endIso) <= Date.parse(startIso) ? "The end must come after the start." : null;
  return { starts, setStarts, ends, setEnds, startIso, endIso, problem };
}

function DateFields({ dates, readOnly }: { dates: ReturnType<typeof useDates>; readOnly: boolean }) {
  return (
    <div className={styles.dateRow}>
      <Field label="Starts" optional hint="Empty: from now.">
        <Input
          type="datetime-local"
          value={dates.starts}
          readOnly={readOnly}
          onChange={(e) => dates.setStarts(e.target.value)}
        />
      </Field>
      <Field label="Ends" optional hint="Empty: until you end it." error={dates.problem ?? undefined}>
        <Input
          type="datetime-local"
          value={dates.ends}
          readOnly={readOnly}
          onChange={(e) => dates.setEnds(e.target.value)}
        />
      </Field>
    </div>
  );
}

function Footer({
  canManage,
  pending,
  label,
  onClose,
  onSave,
}: {
  canManage: boolean;
  pending: boolean;
  label: string;
  onClose: () => void;
  onSave: () => void;
}) {
  return canManage ? (
    <>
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
}: {
  label: string;
  items: Promotions["categories"];
  chosen: readonly string[];
  onChange: (ids: string[]) => void;
  readOnly: boolean;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const shown = items.filter((i) => !term || i.name.toLowerCase().includes(term));
  return (
    <fieldset className={styles.pick} disabled={readOnly}>
      <legend className={styles.pickLegend}>
        {label}
        <span className={styles.pickCount}>{chosen.length} chosen</span>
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
export function OfferPanel({
  offer,
  promotions,
  onClose,
  onSaved,
}: PanelProps & { offer: Offer | null; promotions: Promotions }) {
  const canManage = promotions.canManage;
  const [label, setLabel] = useState(offer?.label ?? "");
  const saving = useSaving(offer?.kind, offer?.value);
  const [appliesTo, setAppliesTo] = useState<Offer["appliesTo"]>(offer?.appliesTo ?? "all");
  const [categoryIds, setCategoryIds] = useState<string[]>([...(offer?.categoryIds ?? [])]);
  const [offeringIds, setOfferingIds] = useState<string[]>([...(offer?.offeringIds ?? [])]);
  const dates = useDates(offer?.startsAt, offer?.endsAt);
  const [on, setOn] = useState(offer?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    if (!label.trim()) return setError("Give the offer a name customers will see.");
    if (!saving.valid) return setError("The saving is 1–90% or up to $1,000 off.");
    if (appliesTo === "categories" && categoryIds.length === 0) return setError("Choose at least one category.");
    if (appliesTo === "dishes" && offeringIds.length === 0) return setError("Choose at least one dish.");
    if (dates.problem) return setError(dates.problem);
    start(async () => {
      const result = await saveOffer({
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
      if (result.ok) onSaved(offer ? `${label.trim()} was saved.` : `${label.trim()} was created.`);
      else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <SidePanel
      title={offer ? offer.label : "New offer"}
      description="Comes off dishes on the menu and at the till. A dish on sale keeps whichever price is lower."
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        <Footer
          canManage={canManage}
          pending={pending}
          label={offer ? "Save offer" : "Create offer"}
          onClose={onClose}
          onSave={save}
        />
      }
    >
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}
      <PanelSection title="Offer">
        <Field label="Name" required hint="Customers see it on the dish, e.g. Grill night.">
          <Input value={label} maxLength={40} readOnly={!canManage} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <SavingFields saving={saving} readOnly={!canManage} />
      </PanelSection>
      <PanelSection title="For">
        <SegmentedControl
          label="Which dishes"
          options={[
            { value: "all" as const, label: "All dishes" },
            { value: "categories" as const, label: "Categories" },
            { value: "dishes" as const, label: "Dishes" },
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
          />
        ) : null}
        {appliesTo === "dishes" ? (
          <PickList
            label="Dishes"
            items={promotions.dishes}
            chosen={offeringIds}
            onChange={setOfferingIds}
            readOnly={!canManage}
          />
        ) : null}
      </PanelSection>
      <PanelSection title="When">
        <DateFields dates={dates} readOnly={!canManage} />
        <Switch
          label="On"
          hint={on ? "It applies between its dates." : "Off: dishes keep their usual price."}
          checked={on}
          disabled={!canManage}
          onChange={(e) => setOn(e.target.checked)}
        />
      </PanelSection>
    </SidePanel>
  );
}

// ---------------------------------------------------------------------------
// Promo code
// ---------------------------------------------------------------------------
export function CodePanel({
  code,
  canManage,
  onClose,
  onSaved,
}: PanelProps & { code: PromoCode | null; canManage: boolean }) {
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

  const save = () => {
    if (!/^[A-Z0-9]{4,20}$/.test(normalized)) return setError("A code is 4–20 letters and numbers, no spaces.");
    if (!saving.valid) return setError("The saving is 1–90% or up to $1,000 off.");
    const min = minimum.trim() ? parseMoney(minimum) : 0;
    if (min === null) return setError("Enter the minimum order like 20.00, or leave it empty.");
    const max = parseCount(maxUses);
    const per = parseCount(perCustomer);
    if (Number.isNaN(max) || Number.isNaN(per)) return setError("Uses are whole numbers, or empty for no limit.");
    if (dates.problem) return setError(dates.problem);
    start(async () => {
      const result = await savePromoCode({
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
      if (result.ok) onSaved(code ? `${normalized} was saved.` : `${normalized} was created.`);
      else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <SidePanel
      title={code ? code.code : "New promo code"}
      description="Typed at checkout or given to the cashier. The order gets the code or its offers, whichever saves more."
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        <Footer
          canManage={canManage}
          pending={pending}
          label={code ? "Save code" : "Create code"}
          onClose={onClose}
          onSave={save}
        />
      }
    >
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}
      {locked ? (
        <Notice tone="info">
          <Lock size={14} aria-hidden="true" /> Used on {code?.uses} {code?.uses === 1 ? "order" : "orders"}, so the
          code and its saving stay as they are. To change them, archive it and make a new one.
        </Notice>
      ) : null}
      <PanelSection title="Code">
        <Field label="Code" required hint="4–20 letters and numbers. Not case-sensitive for customers.">
          <Input
            className={styles.codeInput}
            value={text}
            maxLength={20}
            readOnly={!canManage || locked}
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(e) => setText(e.target.value.replace(/\s/g, ""))}
          />
        </Field>
        <SavingFields saving={saving} readOnly={!canManage || locked} />
      </PanelSection>
      <PanelSection title="Limits">
        <Field label="Minimum order" optional hint="The dishes' total before the code.">
          <Input
            inputMode="decimal"
            placeholder="No minimum"
            value={minimum}
            readOnly={!canManage}
            onChange={(e) => setMinimum(e.target.value)}
          />
        </Field>
        <div className={styles.dateRow}>
          <Field label="Total uses" optional hint="Empty: no limit.">
            <Input
              inputMode="numeric"
              value={maxUses}
              readOnly={!canManage}
              onChange={(e) => setMaxUses(e.target.value)}
            />
          </Field>
          <Field label="Uses per customer" optional hint="By account, email or phone.">
            <Input
              inputMode="numeric"
              value={perCustomer}
              readOnly={!canManage}
              onChange={(e) => setPerCustomer(e.target.value)}
            />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="When">
        <DateFields dates={dates} readOnly={!canManage} />
        <Switch
          label="On"
          hint={on ? "Customers can use it between its dates." : "Off: the code is refused."}
          checked={on}
          disabled={!canManage}
          onChange={(e) => setOn(e.target.checked)}
        />
      </PanelSection>
    </SidePanel>
  );
}

// ---------------------------------------------------------------------------
// Menu banner
// ---------------------------------------------------------------------------
export function BannerPanel({
  banner,
  promotions,
  onClose,
  onSaved,
}: PanelProps & { banner: Banner | null; promotions: Promotions }) {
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

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const shownPhoto = preview ?? (removePhoto ? null : (banner?.imageUrl ?? null));

  const save = () => {
    if (!title.trim()) return setError("Give the banner a headline.");
    if (linkKind === "dish" && !dishId) return setError("Choose the dish the button opens.");
    if (linkKind === "category" && !categoryId) return setError("Choose the category the button opens.");
    if (linkKind !== "none" && !buttonLabel.trim()) return setError("Give the button a label, e.g. Order now.");
    if (dates.problem) return setError(dates.problem);
    const form = new FormData();
    if (banner) form.set("id", banner.id);
    form.set("title", title);
    form.set("body", body);
    form.set("imagePath", banner?.imagePath ?? "");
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
      const result = await saveBanner(form);
      if (result.ok) onSaved(banner ? `${title.trim()} was saved.` : `${title.trim()} was created.`);
      else setError(result.error ?? "Something went wrong.");
    });
  };

  return (
    <SidePanel
      title={banner ? banner.title : "New menu banner"}
      description="Up to three are on at once, turning above the dishes on the menu."
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        <Footer
          canManage={canManage}
          pending={pending}
          label={banner ? "Save banner" : "Create banner"}
          onClose={onClose}
          onSave={save}
        />
      }
    >
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}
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
      <PanelSection title="Banner">
        <Field label="Headline" required>
          <Input value={title} maxLength={60} readOnly={!canManage} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Text" optional hint="One short line.">
          <Input value={body} maxLength={140} readOnly={!canManage} onChange={(e) => setBody(e.target.value)} />
        </Field>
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
            <span className={styles.photoHint}>Wide photos work best (at least 800 × 250). Up to 4 MB.</span>
          </div>
        ) : null}
      </PanelSection>
      <PanelSection title="Button">
        <SegmentedControl
          label="What the button opens"
          options={[
            { value: "none" as const, label: "No button" },
            { value: "dish" as const, label: "A dish" },
            { value: "category" as const, label: "A category" },
          ]}
          value={linkKind}
          onChange={(value) => {
            if (canManage) setLinkKind(value);
          }}
        />
        {linkKind === "dish" ? (
          <Field label="Dish" required>
            <Select value={dishId} disabled={!canManage} onChange={(e) => setDishId(e.target.value)}>
              <option value="">Choose a dish</option>
              {promotions.dishes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {linkKind === "category" ? (
          <Field label="Category" required>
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
        {linkKind !== "none" ? (
          <Field label="Button label" required>
            <Input
              value={buttonLabel}
              maxLength={24}
              placeholder="Order now"
              readOnly={!canManage}
              onChange={(e) => setButtonLabel(e.target.value)}
            />
          </Field>
        ) : null}
      </PanelSection>
      <PanelSection title="When">
        <DateFields dates={dates} readOnly={!canManage} />
        <Switch
          label="On"
          hint={on ? "On the menu between its dates (three at most)." : "Off: not on the menu."}
          checked={on}
          disabled={!canManage}
          onChange={(e) => setOn(e.target.checked)}
        />
      </PanelSection>
    </SidePanel>
  );
}
