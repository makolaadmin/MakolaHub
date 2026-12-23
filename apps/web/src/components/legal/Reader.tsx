"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type WheelEvent,
} from "react";
import { matchingQuestion, sectionAt, sectionMatches, slug, splitMatches, type ReaderSection } from "@/content/reader";
import styles from "./legal.module.css";

/* The open section lives in the address (/terms#payment-and-refunds), so it can be linked and
   survives a reload. Moving between sections replaces the entry: Back leaves the page. */
const MOVED = "makola:reader";
const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  window.addEventListener(MOVED, onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener(MOVED, onChange);
  };
};
const readHash = () => window.location.hash.slice(1);

/** Two columns only where each is still comfortable to read. */
const TWO_COLUMNS_FROM = 720;

interface Props {
  title: string;
  note: string | null;
  notice: string | null;
  searchLabel: string;
  sections: readonly ReaderSection[];
}

/**
 * A long text read without scrolling (UI_UX §2.10): the sections on the left, one of
 * them on the right. A section longer than the space is cut into pages, like a book,
 * to fit whatever the window is. The Next button, the arrow keys, the mouse wheel and
 * a swipe all move through it. Search narrows the sections and marks the words.
 */
export function Reader({ title, note, notice, searchLabel, sections }: Props) {
  const hash = useSyncExternalStore(subscribeHash, readHash, () => "");
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState(false);
  const picker = useRef<HTMLButtonElement>(null);
  const indexId = useId();

  const term = query.trim().length > 1 ? query.trim().toLowerCase() : "";
  const found = sections.filter((s) => sectionMatches(s, term));
  // Searching moves through the matches; with none, the text stays as it was.
  const list = found.length > 0 ? found : sections;
  const active = sectionAt(list, hash) ?? list[0]!;
  const at = list.indexOf(active);
  const place = sections.indexOf(active);

  const open = useCallback((section: ReaderSection) => {
    window.history.replaceState(window.history.state, "", `#${section.id}`);
    window.dispatchEvent(new Event(MOVED));
  }, []);

  const closeMenu = () => {
    if (!menu) return;
    setMenu(false);
    picker.current?.focus();
  };

  return (
    <div
      className={styles.reader}
      onKeyDown={(event) => {
        if (event.key === "Escape") closeMenu();
      }}
    >
      <div className={styles.titleRow}>
        <div>
          <h1>{title}</h1>
          {note ? <p className={styles.updated}>{note}</p> : null}
        </div>
        <button
          ref={picker}
          type="button"
          className={styles.picker}
          aria-expanded={menu}
          aria-controls={indexId}
          onClick={() => setMenu((v) => !v)}
        >
          Sections
          <span>
            {place + 1}/{sections.length}
          </span>
          <ChevronDown aria-hidden="true" />
        </button>
      </div>

      <div id={indexId} className={styles.index} data-open={menu ? "" : undefined}>
        <label className={styles.search}>
          <Search aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder={searchLabel}
            aria-label={searchLabel}
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") closeMenu();
            }}
          />
        </label>
        <p className={styles.found} role="status">
          {!term
            ? ""
            : found.length === 0
              ? "Nothing found. Try another word."
              : `Found in ${found.length} ${found.length === 1 ? "section" : "sections"}`}
        </p>
        <nav aria-label="Sections">
          <ol>
            {(term ? found : sections).map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  aria-current={section === active ? "true" : undefined}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    open(section);
                    closeMenu();
                  }}
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <SectionView
        section={active}
        term={term}
        part={hash}
        notice={notice}
        position={`${place + 1} of ${sections.length}`}
        start={at / list.length}
        share={1 / list.length}
        covered={menu}
        next={list[at + 1] ?? null}
        previous={list[at - 1] ?? null}
        first={list[0]!}
        onOpen={open}
      />
    </div>
  );
}

function SectionView({
  section,
  term,
  part,
  notice,
  position,
  start,
  share,
  covered,
  next,
  previous,
  first,
  onOpen,
}: {
  section: ReaderSection;
  term: string;
  /** The address: a heading inside the section opens the page it is on. */
  part: string;
  notice: string | null;
  position: string;
  /** Where the section starts in the whole text, and how much of it it is (0 to 1). */
  start: number;
  share: number;
  /** The section list lies over the text (phones). */
  covered: boolean;
  next: ReaderSection | null;
  previous: ReaderSection | null;
  first: ReaderSection;
  onOpen: (section: ReaderSection) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const lastWheel = useRef(0);
  const [pages, setPages] = useState(1);
  const [step, setStep] = useState(0);
  const [page, setPage] = useState(0);
  const titleId = useId();
  const current = Math.min(page, pages - 1);

  // Fit the section to the space: one column if it fits, else two where there is room,
  // and as many pages as that takes.
  useLayoutEffect(() => {
    const box = viewport.current;
    const body = text.current;
    if (!box) return;
    box.scrollLeft = 0;
    // Now, not on the scroll event that follows: until then Next would skip pages.
    setPage(0);
    if (!body) {
      setPages(1);
      return;
    }
    const measure = () => {
      const width = box.clientWidth;
      if (width === 0) return;
      const gap = parseFloat(getComputedStyle(body).columnGap) || 0;
      body.style.width = `${width}px`;
      body.style.columnWidth = `${width}px`;
      if (body.scrollWidth > width + 1 && width >= TWO_COLUMNS_FROM) {
        body.style.columnWidth = `${Math.floor((width - gap) / 2)}px`;
      }
      const stride = width + gap;
      setStep(stride);
      setPages(Math.max(1, Math.ceil((body.scrollWidth + gap) / stride - 0.02)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [section]);

  // A search opens the page that holds the first match, a heading's address its page.
  useEffect(() => {
    const box = viewport.current;
    const mark = term
      ? text.current?.querySelector("mark")
      : [...(text.current?.querySelectorAll("h3") ?? [])].find((h) => h.dataset.part === part);
    if (!box || !mark || step === 0) return;
    const left = mark.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    box.scrollLeft = Math.floor((left + 1) / step) * step;
  }, [section, term, part, step, pages]);

  const show = (target: number) => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.current?.scrollTo({ left: target * step, behavior: still ? "instant" : "smooth" });
  };
  const forward = () => {
    if (current < pages - 1) show(current + 1);
    else if (next) onOpen(next);
  };
  const backward = () => {
    if (current > 0) show(current - 1);
    else if (previous) onOpen(previous);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowRight" || event.key === "PageDown") forward();
    else if (event.key === "ArrowLeft" || event.key === "PageUp") backward();
    else return;
    event.preventDefault();
  };

  // One turn of the wheel, or one push on a trackpad, is one page: the events that
  // follow each other closely belong to the same movement.
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const box = viewport.current;
    const root = document.documentElement;
    if (!box || box.scrollHeight > box.clientHeight + 1 || root.scrollHeight > root.clientHeight + 1) return;
    const fresh = event.timeStamp - lastWheel.current > 200;
    lastWheel.current = event.timeStamp;
    if (!fresh) return;
    if (event.deltaY > 0) forward();
    else backward();
  };

  const atEnd = current >= pages - 1 && !next;
  return (
    <section className={styles.section} aria-labelledby={titleId} inert={covered} onWheel={onWheel}>
      <span className={styles.progress} aria-hidden="true">
        <span style={{ transform: `scaleX(${start + (share * (current + 1)) / pages})` }} />
      </span>
      {notice ? <p className={styles.notice}>{notice}</p> : null}
      <header className={styles.sectionHead} aria-live="polite">
        <h2 id={titleId}>
          <Marked text={section.title} term={term} />
        </h2>
        <span>{position}</span>
      </header>

      <div
        ref={viewport}
        className={styles.viewport}
        // Until the text is measured (no scripts yet) it scrolls, so none of it is cut off.
        data-ready={section.questions || step > 0 ? "" : undefined}
        role="group"
        aria-labelledby={titleId}
        tabIndex={section.questions ? undefined : 0}
        onKeyDown={onKeyDown}
        onScroll={(event) => {
          if (step > 0) setPage(Math.round(event.currentTarget.scrollLeft / step));
        }}
      >
        {section.questions ? (
          <Questions key={`${section.id} ${term}`} section={section} term={term} />
        ) : (
          <div className={styles.sheet} style={{ width: pages > 1 ? pages * step : undefined }}>
            <div key={section.id} ref={text} className={styles.text}>
              {section.blocks.map((block, i) =>
                block.kind === "heading" ? (
                  <h3 key={i} data-part={slug(block.text)}>
                    <Marked text={block.text} term={term} />
                  </h3>
                ) : block.kind === "list" ? (
                  <ul key={i}>
                    {block.items.map((item, j) => (
                      <li key={j}>
                        <Marked text={item} term={term} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p key={i}>
                    <Marked text={block.text} term={term} />
                  </p>
                ),
              )}
            </div>
            {/* Where a swipe comes to rest. */}
            {Array.from({ length: pages }, (_, i) => (
              <span key={i} className={styles.stop} style={{ left: i * step }} aria-hidden="true" />
            ))}
          </div>
        )}
      </div>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.previous}
          aria-label={current > 0 ? "Previous page" : "Previous section"}
          disabled={current === 0 && !previous}
          onClick={backward}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <span className={styles.pageCount}>{pages > 1 ? `Page ${current + 1} of ${pages}` : ""}</span>
        <button type="button" className={styles.next} onClick={() => (atEnd ? onOpen(first) : forward())}>
          <span>{current < pages - 1 ? "Next page" : next ? `Next: ${next.title}` : "Back to the start"}</span>
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

/** The FAQ's questions: one open at a time. */
function Questions({ section, term }: { section: ReaderSection; term: string }) {
  const [open, setOpen] = useState<number | null>(() => matchingQuestion(section, term));
  const id = useId();
  return (
    <div className={styles.questions}>
      {section.questions?.map((item, i) => (
        <div key={item.q} className={styles.question} data-open={open === i ? "" : undefined}>
          <h3>
            <button
              type="button"
              aria-expanded={open === i}
              aria-controls={`${id}-${i}`}
              onClick={() => setOpen(open === i ? null : i)}
            >
              <span>
                <Marked text={item.q} term={term} />
              </span>
              <Plus aria-hidden="true" />
            </button>
          </h3>
          <div id={`${id}-${i}`} className={styles.answer} inert={open !== i}>
            <p>
              <Marked text={item.a} term={term} />
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Marked({ text, term }: { text: string; term: string }) {
  if (!term) return text;
  return splitMatches(text, term).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}
