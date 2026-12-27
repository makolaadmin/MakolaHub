"use client";

import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { ImageIcon, Smartphone, Upload } from "lucide-react";
import { Field, Input, SegmentedControl, Select } from "@makola/ui";
import {
  PAGE_LABEL,
  PLACEMENT_LABEL,
  type Advert,
  type AdvertLinkKind,
  type AdvertPage,
  type AdvertPicture,
  type AdvertPlacement,
  type Adverts,
  type AdvertStyle,
} from "@/lib/adverts/adverts";
import {
  discardAdvertPictures,
  saveAdvert,
  uploadAdvertPicture,
  type UploadedPicture,
} from "@/lib/adverts/advert-actions";
import { PanelSection, SidePanel } from "../SidePanel";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import { DateFields, Footer, OnSwitch, useDates, useProblems } from "./PromotionPanels";
import styles from "./promotions.module.css";

/** A picture in the panel: the one saved, or a new file not uploaded yet; null for none. */
type Picked = { file: File; url: string } | { saved: AdvertPicture } | null;

function usePicture(saved: AdvertPicture | null) {
  const [file, setFile] = useState<File | null>(null);
  const [removed, setRemoved] = useState(false);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  const picked: Picked = file && url ? { file, url } : saved && !removed ? { saved } : null;
  return {
    picked,
    src: picked ? ("url" in picked ? picked.url : picked.saved.url) : null,
    choose: (next: File | null) => {
      setFile(next);
      setRemoved(false);
    },
    remove: () => {
      setFile(null);
      setRemoved(true);
    },
  };
}

const PLACEMENTS: ReadonlyArray<{ value: AdvertPlacement; label: string }> = [
  { value: "landing", label: "Main site" },
  { value: "kitchen", label: "Kitchen menu" },
  { value: "both", label: "Both" },
];

/**
 * An advert (ADR-136): the owner's picture shown whole, as a pop-up that greets a visitor once
 * or a flyer in the page, on the main site, the Kitchen menu or both. A wide picture, and if
 * wanted one for phones; words for screen readers; dates; what a tap opens. Nothing about its
 * colour or size: the page decides. 460px, like every promotions panel.
 */
export function AdvertPanel({
  advert,
  data,
  onClose,
  onSaved,
}: {
  advert: Advert | null;
  data: Adverts;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const canManage = advert ? advert.canManage : data.canManageKitchen || data.canManageAll;
  // The pages the person may put it on: the main site is the whole business's.
  const places = PLACEMENTS.filter((p) => (p.value === "kitchen" ? data.canManageKitchen : data.canManageAll));
  const [style, setStyle] = useState<AdvertStyle>(advert?.style ?? "popup");
  const [placement, setPlacement] = useState<AdvertPlacement>(advert?.placement ?? places[0]?.value ?? "kitchen");
  const [name, setName] = useState(advert?.name ?? "");
  const [alt, setAlt] = useState(advert?.altText ?? "");
  const wide = usePicture(advert?.wide ?? null);
  const phone = usePicture(advert?.phone ?? null);
  const [linkKind, setLinkKind] = useState<AdvertLinkKind>(advert?.linkKind ?? "none");
  const [dishId, setDishId] = useState(advert?.linkOfferingId ?? "");
  const [categoryId, setCategoryId] = useState(advert?.linkCategoryId ?? "");
  const [page, setPage] = useState<AdvertPage>(advert?.linkPage ?? "kitchen");
  const [url, setUrl] = useState(advert?.linkUrl ?? "");
  const dates = useDates(advert?.startsAt, advert?.endsAt);
  const [on, setOn] = useState(advert?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const problems = useProblems({
    wide: !wide.picked && "Add a picture",
    name: !name.trim() && "Enter a name",
    alt: !alt.trim() && "Say what the picture says",
    dates: dates.problem,
    link:
      (linkKind === "dish" && !dishId && "Choose a dish") ||
      (linkKind === "category" && !categoryId && "Choose a category") ||
      (linkKind === "url" && !/^https:\/\/\S+\.\S+$/.test(url.trim()) && "Starts with https://"),
  });

  const save = () => {
    setError(null);
    if (!problems.check()) return;
    start(async () => {
      const uploaded: string[] = [];
      let failed: string | null = null;
      const upload = async (picked: Picked, screen: "wide" | "phone"): Promise<UploadedPicture | "keep" | null> => {
        if (!picked || failed) return null;
        if ("saved" in picked) return "keep";
        const form = new FormData();
        form.set("picture", picked.file);
        form.set("screen", screen);
        const fitted = await fitPhotos(form, "advert");
        const result = fitted ? await uploadAdvertPicture(fitted) : { ok: false as const, error: PICTURE_UNREADABLE };
        if (!result.ok) {
          failed = result.error;
          return null;
        }
        uploaded.push(result.picture.path);
        return result.picture;
      };
      const widePicture = await upload(wide.picked, "wide");
      const phonePicture = await upload(phone.picked, "phone");
      if (failed) {
        await discardAdvertPictures(uploaded);
        setError(failed);
        return;
      }
      const result = await saveAdvert({
        id: advert?.id ?? null,
        name,
        style,
        placement,
        altText: alt,
        wide: widePicture,
        phone: phonePicture,
        linkKind,
        linkOfferingId: dishId || null,
        linkCategoryId: categoryId || null,
        linkPage: page,
        linkUrl: url.trim() || null,
        startsAt: dates.startIso,
        endsAt: dates.endIso,
        isActive: on,
      });
      if (result.ok) {
        onSaved(advert ? `${name.trim()} was saved.` : `${name.trim()} was created.`);
      } else {
        await discardAdvertPictures(uploaded);
        setError(result.error ?? "Something went wrong.");
      }
    });
  };

  const kitchenCategories = data.categories.filter((c) => c.division === "kitchen");
  const storeCategories = data.categories.filter((c) => c.division === "store");

  return (
    <SidePanel
      title={advert ? advert.name : "New advert"}
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        <Footer
          canManage={canManage}
          pending={pending}
          error={error}
          label={advert ? "Save advert" : "Create advert"}
          onClose={onClose}
          onSave={save}
        />
      }
    >
      <div className={styles.previewBlock}>
        {/* The pictures as they are kept: whole, never cropped. */}
        <div className={styles.advertPictures} data-problem={problems.shown("wide") ? "" : undefined}>
          <PictureSlot
            label="Wide screens"
            icon={<ImageIcon aria-hidden="true" />}
            src={wide.src}
            canManage={canManage}
            required
            problem={problems.shown("wide")}
            onChoose={wide.choose}
          />
          <PictureSlot
            label="Phones"
            icon={<Smartphone aria-hidden="true" />}
            src={phone.src}
            canManage={canManage}
            onChoose={phone.choose}
            onRemove={phone.src ? phone.remove : undefined}
            narrow
          />
        </div>
        <p className={styles.advertHint}>
          Shown whole, never cropped. JPG, PNG or WebP. Without a phone picture, phones show the wide one.
        </p>
      </div>
      <PanelSection title="Advert" quiet>
        <div className={styles.fields}>
          <SegmentedControl
            label="Style"
            options={[
              { value: "popup" as const, label: "Pop-up" },
              { value: "flyer" as const, label: "Flyer" },
            ]}
            value={style}
            onChange={(next) => {
              if (canManage) setStyle(next);
            }}
          />
          <p className={styles.advertNote}>
            {style === "popup"
              ? "Opens over the page once for each visitor, and closes with one tap. Never at checkout."
              : "Sits in the page, under the top of the main site or above the Kitchen's dishes."}
          </p>
          {canManage && places.length > 1 ? (
            <SegmentedControl label="Where" options={places} value={placement} onChange={setPlacement} />
          ) : (
            <p className={styles.advertNote}>Shows on the {PLACEMENT_LABEL[placement].replace("Main", "main")}.</p>
          )}
          <Field label="Name" required hint="For you; customers do not see it" error={problems.shown("name")}>
            <Input value={name} maxLength={60} readOnly={!canManage} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field
            label="What it says"
            required
            hint="Read aloud to people who cannot see the picture"
            error={problems.shown("alt")}
          >
            <Input
              value={alt}
              maxLength={250}
              placeholder="Jollof Friday: 20% off every Friday in March"
              readOnly={!canManage}
              onChange={(e) => setAlt(e.target.value)}
            />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Schedule" aside={<OnSwitch on={on} setOn={setOn} disabled={!canManage} />}>
        <div className={styles.fields}>
          <DateFields dates={dates} readOnly={!canManage} />
        </div>
      </PanelSection>
      {/* Last, because it grows: nothing below it moves. */}
      <PanelSection title="When tapped">
        <div className={styles.fields}>
          <SegmentedControl
            label="What a tap opens"
            options={[
              { value: "none" as const, label: "Nothing" },
              { value: "dish" as const, label: "Dish" },
              { value: "category" as const, label: "Category" },
              { value: "page" as const, label: "Page" },
              { value: "url" as const, label: "Link" },
            ]}
            value={linkKind}
            onChange={(next) => {
              if (canManage) setLinkKind(next);
            }}
          />
          {linkKind === "dish" ? (
            <Field label="Dish" required error={problems.shown("link")}>
              <Select value={dishId} disabled={!canManage} onChange={(e) => setDishId(e.target.value)}>
                <option value="">Choose a dish</option>
                {data.dishes.map((d) => (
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
                {kitchenCategories.length ? (
                  <optgroup label="Kitchen">
                    {kitchenCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {storeCategories.length ? (
                  <optgroup label="Store">
                    {storeCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </Select>
            </Field>
          ) : null}
          {linkKind === "page" ? (
            <Field label="Page" required>
              <Select value={page} disabled={!canManage} onChange={(e) => setPage(e.target.value as AdvertPage)}>
                {(Object.keys(PAGE_LABEL) as AdvertPage[]).map((p) => (
                  <option key={p} value={p}>
                    {PAGE_LABEL[p]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {linkKind === "url" ? (
            <Field label="Web address" required hint="Opens in a new tab" error={problems.shown("link")}>
              <Input
                type="url"
                inputMode="url"
                value={url}
                maxLength={500}
                placeholder="https://"
                readOnly={!canManage}
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
          ) : null}
        </div>
      </PanelSection>
    </SidePanel>
  );
}

/** One picture: what it looks like, and a button to add or replace it. */
function PictureSlot({
  label,
  icon,
  src,
  canManage,
  required,
  narrow,
  problem,
  onChoose,
  onRemove,
}: {
  label: string;
  icon: ReactNode;
  src: string | null;
  canManage: boolean;
  required?: boolean;
  narrow?: boolean;
  problem?: string;
  onChoose: (file: File | null) => void;
  onRemove?: () => void;
}) {
  return (
    <div className={styles.advertSlot} data-narrow={narrow ? "" : undefined}>
      <div className={styles.advertFrame} data-empty={src ? undefined : ""} data-problem={problem ? "" : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt="" /> : icon}
      </div>
      <span className={styles.advertSlotLabel}>
        {label}
        {required ? null : <small> · optional</small>}
      </span>
      {problem ? <span className={styles.advertProblem}>{problem}</span> : null}
      {canManage ? (
        <span className={styles.advertSlotActions}>
          <label className={styles.upload}>
            <Upload aria-hidden="true" />
            {src ? "Replace" : "Add"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label={`${src ? "Replace" : "Add"} the picture for ${label.toLowerCase()}`}
              onChange={(e) => onChoose(e.target.files?.[0] ?? null)}
            />
          </label>
          {onRemove ? (
            <button type="button" className={styles.removePhoto} onClick={onRemove}>
              Remove
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
