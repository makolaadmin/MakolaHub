"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Field, Input, SegmentedControl, Textarea } from "@makola/ui";
import {
  LIMITS,
  MIDDLE,
  ORIGINAL,
  problemsOf,
  type Landing,
  type LandingSections,
  type MiddleKey,
  type SectionKey,
} from "@/lib/landing/landing";
import { discardLandingPictures, saveLandingSection, uploadLandingPicture } from "@/lib/landing/landing-actions";
import { Hero, MiddlePart } from "@/app/landing/_components/LandingBody";
import { Footer, useProblems } from "../promotions/PromotionPanels";
import { PanelSection, SidePanel } from "../SidePanel";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import { LandingPreview } from "./LandingPreview";
import { CardRows, LinkRows, MIDDLE_NAME, PhotoRows, type EditorData } from "./PartFields";
import styles from "./landing-editor.module.css";

/** Every part with a panel; `layout` is changed in the list itself. */
export type PartKey = Exclude<SectionKey, "layout">;

export const PART_NAME: Record<PartKey, string> = {
  header: "Header",
  hero: "Top of the page",
  ...MIDDLE_NAME,
  footer: "Footer",
  search: "Search engines",
};

const isMiddle = (key: PartKey): key is MiddleKey => MIDDLE.includes(key as MiddleKey);

/**
 * Photos chosen in the panel, shown from the browser's own copy (a `blob:` address standing in
 * the draft) and uploaded only with the save.
 */
function usePhotos() {
  const files = useRef(new Map<string, File>());
  useEffect(() => {
    const chosen = files.current;
    return () => chosen.forEach((_, url) => URL.revokeObjectURL(url));
  }, []);
  return {
    pick: (file: File) => {
      const url = URL.createObjectURL(file);
      files.current.set(url, file);
      return url;
    },
    /** The draft with each new photo uploaded; or why one was refused, with nothing left behind. */
    upload: async <T,>(draft: T, place: "top" | "part") => {
      let text = JSON.stringify(draft);
      const paths: string[] = [];
      for (const [url, file] of files.current) {
        if (!text.includes(`"${url}"`)) continue;
        const form = new FormData();
        form.set("picture", file);
        form.set("place", place);
        const fitted = await fitPhotos(form, place === "top" ? "landingTop" : "landingPart");
        const result = fitted ? await uploadLandingPicture(fitted) : { ok: false as const, error: PICTURE_UNREADABLE };
        if (!result.ok) {
          if (paths.length > 0) await discardLandingPictures(paths);
          return { ok: false as const, error: result.error };
        }
        paths.push(result.path);
        text = text.replaceAll(`"${url}"`, `"${result.path}"`);
      }
      return { ok: true as const, content: JSON.parse(text) as T, paths };
    },
  };
}

/** One part of the landing page, with what it will look like above its fields. */
export function PartPanel({
  part,
  data,
  onClose,
  onSaved,
}: {
  part: PartKey;
  data: EditorData;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [draft, setDraft] = useState<LandingSections>(data.landing.sections);
  // The version the person is changing, whatever the page behind hears meanwhile.
  const [version] = useState(data.landing.versions[part]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const photos = usePhotos();
  const problems = useProblems<string>(problemsOf(part, draft[part]));
  const landing: Landing = { ...data.landing, sections: draft };
  const shown = { ...data, landing, preview: true };

  const save = () => {
    setError(null);
    if (!problems.check()) return;
    start(async () => {
      const uploaded = await photos.upload(draft[part], part === "hero" ? "top" : "part");
      if (!uploaded.ok) return setError(uploaded.error);
      const result = await saveLandingSection(part, uploaded.content, version);
      if (result.ok) return onSaved(`${PART_NAME[part]} saved.`);
      if (uploaded.paths.length > 0) await discardLandingPictures(uploaded.paths);
      setError(result.error);
    });
  };

  const FIELDS: Record<PartKey, () => ReactNode> = {
    header: () => <HeaderFields {...fields("header")} />,
    hero: () => <HeroFields {...fields("hero")} />,
    categories: () => <CategoriesFields {...fields("categories")} />,
    favorites: () => <FavoritesFields {...fields("favorites")} />,
    banner: () => <BannerFields {...fields("banner")} />,
    footer: () => <FooterFields {...fields("footer")} />,
    search: () => <SearchFields {...fields("search")} />,
  };
  function fields<K extends PartKey>(key: K): FieldsProps<K> {
    return {
      value: draft[key],
      set: (patch) => setDraft((now) => ({ ...now, [key]: { ...now[key], ...patch } })),
      data: { ...data, landing },
      problem: problems.shown,
      pick: photos.pick,
    };
  }

  return (
    <SidePanel
      title={PART_NAME[part]}
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={<Footer canManage pending={pending} error={error} label="Save" onClose={onClose} onSave={save} />}
    >
      {part === "hero" || isMiddle(part) ? (
        <div className={styles.partPreview} inert>
          <LandingPreview>
            {part === "hero" ? <Hero {...shown} /> : <MiddlePart part={part} {...shown} />}
          </LandingPreview>
        </div>
      ) : null}
      {FIELDS[part]()}
    </SidePanel>
  );
}

interface FieldsProps<K extends PartKey> {
  readonly value: LandingSections[K];
  readonly set: (patch: Partial<LandingSections[K]>) => void;
  readonly data: EditorData;
  readonly problem: (field: string) => string | undefined;
  readonly pick: (file: File) => string;
}

/** One line of text. */
function Line({
  label,
  value,
  max,
  hint,
  error,
  required,
  onChange,
}: {
  label: string;
  value: string | null;
  max: number;
  hint?: string;
  error?: string;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} hint={hint} error={error} required={required} optional={!required}>
      <Input value={value ?? ""} maxLength={max} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function HeaderFields({ value, set, data, problem }: FieldsProps<"header">) {
  return (
    <>
      <PanelSection title="Header" quiet>
        <Line
          label="Under the name"
          value={value.tagline}
          max={LIMITS.tagline}
          hint="Shown on the main site, the Kitchen and the Store"
          onChange={(tagline) => set({ tagline })}
        />
      </PanelSection>
      <PanelSection title="Links">
        <LinkRows
          field="links"
          links={value.links}
          max={LIMITS.navLinks}
          wordsMax={LIMITS.link}
          data={data}
          problem={problem}
          onChange={(links) => set({ links })}
        />
      </PanelSection>
    </>
  );
}

function HeroFields({ value, set, data, problem, pick }: FieldsProps<"hero">) {
  return (
    <>
      <PanelSection title="Background">
        <SegmentedControl
          label="Background"
          options={[
            { value: "video" as const, label: "Video" },
            { value: "photos" as const, label: "Photos" },
          ]}
          value={value.background}
          onChange={(background) => set({ background })}
        />
        {value.background === "photos" ? (
          <PhotoRows value={value} places={data.places} problem={problem} pick={pick} onChange={set} />
        ) : null}
      </PanelSection>
      <PanelSection title="Words">
        <div className={styles.fields}>
          <Line label="Label" value={value.label} max={LIMITS.label} onChange={(label) => set({ label })} />
          <Line
            label="Heading"
            required
            value={value.title}
            max={LIMITS.title}
            error={problem("title")}
            onChange={(title) => set({ title })}
          />
          <Line
            label="Heading, in yellow"
            value={value.accent}
            max={LIMITS.accent}
            onChange={(accent) => set({ accent })}
          />
          <Line label="Line" value={value.line} max={LIMITS.line} onChange={(line) => set({ line })} />
        </div>
      </PanelSection>
      <PanelSection title="Buttons">
        <LinkRows
          field="buttons"
          noun="button"
          links={value.buttons}
          max={LIMITS.buttons}
          wordsMax={LIMITS.link}
          data={data}
          problem={problem}
          onChange={(buttons) => set({ buttons })}
        />
      </PanelSection>
    </>
  );
}

function CategoriesFields({ value, set, data, problem, pick }: FieldsProps<"categories">) {
  return (
    <>
      <PanelSection title="Words" quiet>
        <Line
          label="Heading"
          required
          value={value.title}
          max={LIMITS.heading}
          error={problem("title")}
          onChange={(title) => set({ title })}
        />
      </PanelSection>
      <PanelSection title="Categories">
        <CardRows
          items={value.items}
          max={LIMITS.tiles}
          data={data}
          problem={problem}
          pick={pick}
          onChange={(items) => set({ items })}
        />
      </PanelSection>
    </>
  );
}

function FavoritesFields({ value, set, data, problem, pick }: FieldsProps<"favorites">) {
  return (
    <>
      <PanelSection title="Words" quiet>
        <div className={styles.fields}>
          <Line
            label="Heading"
            required
            value={value.title}
            max={LIMITS.heading}
            error={problem("title")}
            onChange={(title) => set({ title })}
          />
          <Line label="Line" value={value.line} max={LIMITS.subheading} onChange={(line) => set({ line })} />
        </div>
      </PanelSection>
      <PanelSection title="Categories">
        <CardRows
          items={value.items}
          max={LIMITS.cards}
          data={data}
          problem={problem}
          pick={pick}
          onChange={(items) => set({ items })}
        />
      </PanelSection>
    </>
  );
}

function BannerFields({ value, set, data, problem, pick }: FieldsProps<"banner">) {
  // Typed freely; what counts is the lines with words in them.
  const [points, setPoints] = useState(value.points.join("\n"));
  return (
    <>
      <PanelSection title="Words" quiet>
        <div className={styles.fields}>
          <Line
            label="Heading"
            required
            value={value.title}
            max={LIMITS.heading}
            error={problem("title")}
            onChange={(title) => set({ title })}
          />
          <Field label="Points" optional hint={`One on each line, up to ${LIMITS.points}`}>
            <Textarea
              value={points}
              rows={6}
              onChange={(e) => {
                const lines = e.target.value.split("\n").map((line) => line.slice(0, LIMITS.point));
                setPoints(lines.join("\n"));
                const filled = lines.map((line) => line.trim()).filter(Boolean);
                set({ points: filled.slice(0, LIMITS.points) });
              }}
            />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Photos">
        <div className={styles.fields}>
          <PhotoRows
            value={value}
            places={data.places}
            problem={problem}
            pick={pick}
            onChange={set}
            onOriginal={
              value.photos.includes(ORIGINAL.banner.photos[0]!)
                ? undefined
                : () => set({ photos: ORIGINAL.banner.photos })
            }
          />
          <Line
            label="What they show"
            required
            value={value.alt}
            max={LIMITS.alt}
            hint="Read aloud to people who cannot see the photos"
            error={problem("alt")}
            onChange={(alt) => set({ alt })}
          />
        </div>
      </PanelSection>
      <PanelSection title="Button">
        <LinkRows
          field="buttons"
          noun="button"
          links={value.buttons}
          max={1}
          wordsMax={LIMITS.link}
          data={data}
          problem={problem}
          onChange={(buttons) => set({ buttons })}
        />
      </PanelSection>
    </>
  );
}

function FooterFields({ value, set, data, problem }: FieldsProps<"footer">) {
  return (
    <>
      <PanelSection title="Words" quiet>
        <div className={styles.fields}>
          <Line label="Under the name" value={value.line} max={LIMITS.footerLine} onChange={(line) => set({ line })} />
          <Line
            label="Last words"
            value={value.closing}
            max={LIMITS.closing}
            hint="At the end of the last row"
            onChange={(closing) => set({ closing })}
          />
        </div>
      </PanelSection>
      <PanelSection title="Explore">
        <LinkRows
          field="links"
          links={value.links}
          max={LIMITS.footerLinks}
          wordsMax={LIMITS.footerLink}
          data={data}
          problem={problem}
          onChange={(links) => set({ links })}
        />
      </PanelSection>
    </>
  );
}

function SearchFields({ value, set, problem }: FieldsProps<"search">) {
  return (
    <>
      <div className={styles.result} aria-hidden="true">
        <span className={styles.resultTitle}>{value.title}</span>
        <p className={styles.resultText}>{value.description}</p>
      </div>
      <PanelSection title="Words" quiet>
        <div className={styles.fields}>
          <Line
            label="Title"
            required
            value={value.title}
            max={LIMITS.searchTitle}
            hint="Also the name of the browser tab"
            error={problem("title")}
            onChange={(title) => set({ title })}
          />
          <Field label="Description" required error={problem("description")}>
            <Textarea
              value={value.description}
              rows={4}
              maxLength={LIMITS.searchDescription}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
        </div>
      </PanelSection>
    </>
  );
}
