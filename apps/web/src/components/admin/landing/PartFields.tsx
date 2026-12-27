"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ImageIcon, Plus, Upload, X } from "lucide-react";
import { Input, SegmentedControl, Select } from "@makola/ui";
import {
  cardPicture,
  LIMITS,
  pictureSrc,
  SECONDS,
  TRANSITIONS,
  type Landing,
  type LandingCard,
  type LandingCategory,
  type LandingLink,
  type LandingPhotos,
  type MiddleKey,
  type Places,
  type Transition,
} from "@/lib/landing/landing";
import admin from "../admin.module.css";
import styles from "./landing-editor.module.css";

export interface EditorData {
  readonly landing: Landing;
  /** Null when the catalogue could not be read. */
  readonly categories: readonly LandingCategory[] | null;
  readonly places: Places;
}

/** The parts by the names the editor uses for them. */
export const MIDDLE_NAME: Record<MiddleKey, string> = {
  categories: "Categories",
  favorites: "Favorites",
  banner: "Banner",
};

type Problem = (field: string) => string | undefined;

const swap = <T,>(list: readonly T[], i: number, by: -1 | 1): T[] => {
  const next = [...list];
  [next[i], next[i + by]] = [next[i + by]!, next[i]!];
  return next;
};
const replace = <T,>(list: readonly T[], i: number, item: T): T[] => list.map((old, j) => (j === i ? item : old));

/** Up, down and remove, at the end of a row. */
function RowTools<T>({
  list,
  index,
  name,
  onChange,
}: {
  list: readonly T[];
  index: number;
  name: string;
  onChange: (list: T[]) => void;
}) {
  return (
    <span className={styles.rowTools}>
      {list.length > 1 ? (
        <>
          <button
            type="button"
            className={admin.orderButton}
            aria-label={`Move ${name} up`}
            disabled={index === 0}
            onClick={() => onChange(swap(list, index, -1))}
          >
            <ArrowUp aria-hidden="true" />
          </button>
          <button
            type="button"
            className={admin.orderButton}
            aria-label={`Move ${name} down`}
            disabled={index === list.length - 1}
            onClick={() => onChange(swap(list, index, 1))}
          >
            <ArrowDown aria-hidden="true" />
          </button>
        </>
      ) : null}
      <button
        type="button"
        className={admin.orderButton}
        aria-label={`Remove ${name}`}
        onClick={() => onChange(list.filter((_, j) => j !== index))}
      >
        <X aria-hidden="true" />
      </button>
    </span>
  );
}

function AddRow({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className={styles.add} onClick={onClick}>
      <Plus aria-hidden="true" />
      {children}
    </button>
  );
}

function RowProblem({ id, children }: { id: string; children: string | undefined }) {
  return children ? (
    <p id={id} className={styles.problem} role="alert" data-problem="">
      {children}
    </p>
  ) : null;
}

/** Categories under Kitchen and Store; one that is saved but no longer on show stays in the list, marked. */
function CategoryOptions({
  categories,
  value,
  prefix = "",
}: {
  categories: readonly LandingCategory[];
  value: string;
  prefix?: string;
}) {
  const known = !value || categories.some((c) => prefix + c.key === value);
  return (
    <>
      {known ? null : <option value={value}>{value.split("/").at(-1)} (not on show)</option>}
      {(["kitchen", "store"] as const).map((division) => (
        <optgroup key={division} label={division === "kitchen" ? "Kitchen" : "Store"}>
          {categories
            .filter((c) => c.key.startsWith(`${division}/`))
            .map((c) => (
              <option key={c.key} value={prefix + c.key}>
                {c.name}
                {c.stocked ? "" : " (nothing for sale)"}
              </option>
            ))}
        </optgroup>
      ))}
    </>
  );
}

/** Links: the words, and one list of everything they can open. */
export function LinkRows({
  field,
  links,
  max,
  wordsMax,
  noun = "link",
  data,
  problem,
  onChange,
}: {
  field: "links" | "buttons";
  links: readonly LandingLink[];
  max: number;
  wordsMax: number;
  noun?: "link" | "button";
  data: EditorData;
  problem: Problem;
  onChange: (links: LandingLink[]) => void;
}) {
  const { sections } = data.landing;
  const off = (key: MiddleKey) => (sections.layout.off.includes(key) ? " (off)" : "");
  return (
    <div className={styles.fields}>
      {links.length > 0 ? (
        <ul className={styles.rows}>
          {links.map((link, i) => {
            const set = (patch: Partial<LandingLink>) => onChange(replace(links, i, { ...link, ...patch }));
            const web = link.to.startsWith("https:");
            const name = link.label.trim() || `${noun} ${i + 1}`;
            const words = problem(`${field}.${i}.label`);
            const opens = problem(`${field}.${i}.to`);
            const id = `${field}-${i}-problem`;
            return (
              <li key={i} className={styles.row}>
                <div className={styles.rowLine}>
                  <Input
                    aria-label={`Words of ${noun} ${i + 1}`}
                    aria-invalid={Boolean(words)}
                    aria-describedby={words ? id : undefined}
                    value={link.label}
                    maxLength={wordsMax}
                    placeholder="Words"
                    onChange={(e) => set({ label: e.target.value })}
                  />
                  <RowTools list={links} index={i} name={name} onChange={onChange} />
                </div>
                <Select
                  aria-label={`What ${noun} ${i + 1} opens`}
                  aria-invalid={Boolean(opens && !web)}
                  aria-describedby={opens ? id : undefined}
                  value={web ? "https://" : link.to}
                  onChange={(e) => set({ to: e.target.value })}
                >
                  {link.to ? null : <option value="">Opens…</option>}
                  <optgroup label="Pages">
                    <option value="page:kitchen">Makola Kitchen</option>
                    <option value="page:store">Makola Store</option>
                    <option value="page:faq">Questions and answers</option>
                    <option value="page:sign-up">Create an account</option>
                  </optgroup>
                  <optgroup label="On this page">
                    {sections.layout.order.map((key) => (
                      <option key={key} value={`section:${key}`}>
                        {MIDDLE_NAME[key]}
                        {off(key)}
                      </option>
                    ))}
                    <option value="section:visit">Address and hours</option>
                  </optgroup>
                  <CategoryOptions
                    categories={data.categories ?? []}
                    value={link.to.startsWith("category:") ? link.to : ""}
                    prefix="category:"
                  />
                  <optgroup label="Elsewhere">
                    <option value="https://">Web address</option>
                  </optgroup>
                </Select>
                {web ? (
                  <Input
                    type="url"
                    inputMode="url"
                    aria-label={`Web address of ${noun} ${i + 1}`}
                    aria-invalid={Boolean(opens)}
                    aria-describedby={opens ? id : undefined}
                    value={link.to}
                    maxLength={500}
                    // The start stays, so it is always an address and never another kind of link.
                    onChange={(e) => set({ to: `https://${e.target.value.replace(/^(https?:\/*)?/i, "")}` })}
                  />
                ) : null}
                <RowProblem id={id}>{words ?? opens}</RowProblem>
              </li>
            );
          })}
        </ul>
      ) : null}
      {links.length < max ? (
        <AddRow onClick={() => onChange([...links, { label: "", to: "" }])}>Add a {noun}</AddRow>
      ) : null}
    </div>
  );
}

/** A button that opens the file picker; the photo shows at once and is uploaded with the save. */
export function ChoosePhoto({
  className,
  label,
  children,
  multiple = false,
  onChoose,
}: {
  className: string;
  label: string;
  children: ReactNode;
  multiple?: boolean;
  /** At least one. */
  onChoose: (files: File[]) => void;
}) {
  return (
    <label className={className}>
      {children}
      <input
        type="file"
        multiple={multiple}
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label={label}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.length > 0) onChoose(files);
          // The same file can be chosen again after "Remove".
          e.target.value = "";
        }}
      />
    </label>
  );
}

const TRANSITION_NAME: Record<Transition, string> = { fade: "Fade", slide: "Slide", zoom: "Zoom" };

/** The photos at the top or in the banner, in their order; with two or more, how they change. */
export function PhotoRows({
  value: { photos, transition, seconds },
  places,
  problem,
  pick,
  onChange,
  onOriginal,
}: {
  value: LandingPhotos;
  places: Places;
  problem: Problem;
  pick: (file: File) => string;
  onChange: (patch: Partial<LandingPhotos>) => void;
  /** Back to the photo the site came with; left out while it shows. */
  onOriginal?: () => void;
}) {
  const wrong = problem("photos");
  return (
    <div className={styles.fields}>
      {photos.length > 0 ? (
        <ul className={styles.rows}>
          {photos.map((photo, i) => {
            const name = `photo ${i + 1}`;
            return (
              <li key={photo} className={styles.row}>
                <div className={styles.photoRow}>
                  <span className={styles.photoThumb}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={pictureSrc(photo, places)} alt="" />
                  </span>
                  <ChoosePhoto
                    className={styles.textButton!}
                    label={`Replace ${name}`}
                    onChoose={([file]) => onChange({ photos: replace(photos, i, pick(file!)) })}
                  >
                    Replace
                  </ChoosePhoto>
                  <RowTools list={photos} index={i} name={name} onChange={(next) => onChange({ photos: next })} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <RowProblem id="photos-problem">{wrong}</RowProblem>
      <div className={styles.photoLine}>
        {photos.length < LIMITS.photos ? (
          <ChoosePhoto
            className={styles.add!}
            label="Add photos"
            multiple
            onChoose={(files) => onChange({ photos: [...photos, ...files.map(pick)].slice(0, LIMITS.photos) })}
          >
            <Upload aria-hidden="true" />
            Add photos
          </ChoosePhoto>
        ) : null}
        {onOriginal ? (
          <button type="button" className={styles.textButton} onClick={onOriginal}>
            Use the original
          </button>
        ) : null}
        <span className={styles.photoHint}>Up to {LIMITS.photos}</span>
      </div>
      {photos.length > 1 ? (
        <>
          <div className={styles.choice}>
            <span className={styles.choiceName}>Transition</span>
            <SegmentedControl
              label="Transition"
              options={TRANSITIONS.map((t) => ({ value: t, label: TRANSITION_NAME[t] }))}
              value={transition}
              onChange={(next) => onChange({ transition: next })}
            />
          </div>
          <div className={styles.choice}>
            <span className={styles.choiceName}>Seconds each</span>
            <SegmentedControl
              label="Seconds each"
              options={SECONDS.map((n) => ({ value: String(n), label: n }))}
              value={String(seconds)}
              onChange={(next) => onChange({ seconds: Number(next) })}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Category cards: which category, in which order, with which photo. */
export function CardRows({
  items,
  max,
  data: { categories, places },
  problem,
  pick,
  onChange,
}: {
  items: readonly LandingCard[];
  max: number;
  data: EditorData;
  problem: Problem;
  pick: (file: File) => string;
  onChange: (items: LandingCard[]) => void;
}) {
  return (
    <div className={styles.fields}>
      <ul className={styles.rows}>
        {items.map((item, i) => {
          const set = (patch: Partial<LandingCard>) => onChange(replace(items, i, { ...item, ...patch }));
          const category = categories?.find((c) => c.key === item.category);
          const { src, own } = cardPicture(item, category, places);
          const name = category?.name ?? `category ${i + 1}`;
          const wrong = problem(`items.${i}.category`);
          const id = `items-${i}-problem`;
          return (
            <li key={i} className={styles.row}>
              <div className={styles.card}>
                <span className={styles.thumb} data-zoom={own && item.zoom ? "" : undefined}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src ? <img src={src} alt="" /> : <ImageIcon aria-hidden="true" />}
                </span>
                <div className={styles.cardBody}>
                  <div className={styles.rowLine}>
                    <Select
                      aria-label={`Category ${i + 1}`}
                      aria-invalid={Boolean(wrong)}
                      aria-describedby={wrong ? id : undefined}
                      value={item.category}
                      // Another category brings its own photo, not this one's.
                      onChange={(e) => set({ category: e.target.value, photo: null, zoom: false })}
                    >
                      {item.category ? null : <option value="">Choose a category</option>}
                      <CategoryOptions categories={categories ?? []} value={item.category} />
                    </Select>
                    <RowTools list={items} index={i} name={name} onChange={onChange} />
                  </div>
                  <div className={styles.photoTools}>
                    <ChoosePhoto
                      className={styles.textButton!}
                      label={`Change the photo of ${name}`}
                      onChoose={([file]) => set({ photo: pick(file!) })}
                    >
                      Change photo
                    </ChoosePhoto>
                    {own ? (
                      <>
                        <button
                          type="button"
                          className={styles.textButton}
                          aria-label={`Remove the photo of ${name}`}
                          onClick={() => set({ photo: null, zoom: false })}
                        >
                          Remove
                        </button>
                        <label className={styles.zoom}>
                          <input
                            type="checkbox"
                            aria-label={`Zoom in on ${name}`}
                            checked={item.zoom}
                            onChange={(e) => set({ zoom: e.target.checked })}
                          />
                          Zoom in
                        </label>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <RowProblem id={id}>{wrong}</RowProblem>
            </li>
          );
        })}
      </ul>
      <RowProblem id="items-problem">{problem("items")}</RowProblem>
      {items.length < max ? (
        <AddRow onClick={() => onChange([...items, { category: "", photo: null, zoom: false }])}>Add a category</AddRow>
      ) : null}
    </div>
  );
}
