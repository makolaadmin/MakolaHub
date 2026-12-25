"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CornerDownLeft, EyeOff, MousePointerClick, Sparkles, X } from "lucide-react";
import styles from "./ask.module.css";

/** The box's width (ask.module.css) and the room kept from the window's edges, in pixels. */
const WIDTH = 440;
const EDGE = 12;

/** What a picked part of the page is called on its chip: its name, else its words, else its tag. */
function describe(element: Element): string {
  const named = element.closest("[aria-label]")?.getAttribute("aria-label");
  const words = (element as HTMLElement).innerText?.replace(/\s+/g, " ").trim();
  const text = named || words || element.tagName.toLowerCase();
  return text.length > 48 ? `${text.slice(0, 47)}…` : text;
}

/**
 * For now Ask is the page's own search (owner, 2026-12-24): the text goes into the page's search
 * box (in the page itself first, else the top bar's) as if typed there, and a search inside a
 * form is sent. False when the page has no search.
 */
function searchPage(text: string): boolean {
  const field =
    document.querySelector<HTMLInputElement>('main input[type="search"]') ??
    document.querySelector<HTMLInputElement>('header input[type="search"]');
  if (!field) return false;
  // Through the input's own setter, so a React-controlled box sees the change.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, text);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.form?.requestSubmit();
  return true;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The Ask button and its box (owner request, 2026-12-24: Claude's design). In Admin it sits
 * right of Sign out; it is meant for the customer sites later. The box opens centred across the
 * window, level with the button's foot, in the top layer (so a scrolling sidebar never clips
 * it), as one row: what is typed, **Point at something** (pick a part of the page, shown as a
 * chip at the start), **Hide** and **Enter**. Enter searches the page for now (`searchPage`).
 * Only Hide or Escape hide it (a click elsewhere does not: owner, 2026-12-24), and what was
 * typed stays. Point at something and Hide are icons alone, named on hover.
 */
export function AskButton({ className, onOpen }: { className?: string; onOpen?: () => void }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [pointing, setPointing] = useState(false);
  const [hover, setHover] = useState<Box | null>(null);
  /** Said under the line when Enter found nothing to search on this page. */
  const [note, setNote] = useState<string | null>(null);

  const show = useCallback(() => {
    const from = button.current?.getBoundingClientRect();
    const panel = box.current;
    if (!from || !panel) return;
    const width = Math.min(WIDTH, window.innerWidth - 2 * EDGE);
    panel.style.left = `${(window.innerWidth - width) / 2}px`;
    panel.style.bottom = `${Math.max(EDGE, window.innerHeight - from.bottom)}px`;
    if (!panel.matches(":popover-open")) panel.showPopover();
    setOpen(true);
    input.current?.focus();
    onOpen?.();
  }, [onOpen]);
  const hide = useCallback(() => {
    if (box.current?.matches(":popover-open")) box.current.hidePopover();
    setOpen(false);
  }, []);

  // Pointing: an outline follows the pointer; a click picks that part, Escape gives up.
  useEffect(() => {
    if (!pointing) return;
    const mine = (at: Element | null) =>
      !at ||
      Boolean(box.current?.contains(at)) ||
      Boolean(button.current?.contains(at)) ||
      Boolean(hint.current?.contains(at));
    const move = (event: PointerEvent) => {
      const at = document.elementFromPoint(event.clientX, event.clientY);
      if (mine(at)) return setHover(null);
      const r = at!.getBoundingClientRect();
      setHover({ left: r.left - 2, top: r.top - 2, width: r.width + 4, height: r.height + 4 });
    };
    const done = (picked: string | null) => {
      setPointing(false);
      setHover(null);
      if (picked) setTarget(picked);
      show();
    };
    const pick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      // The hint's Cancel (a phone has no Escape key).
      if (hint.current?.contains(event.target as Node)) return done(null);
      const at = document.elementFromPoint(event.clientX, event.clientY);
      done(mine(at) ? null : describe(at!));
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      done(null);
    };
    // Capture, so the page's own links and buttons do not act on the picking click.
    document.addEventListener("pointermove", move, true);
    document.addEventListener("click", pick, true);
    document.addEventListener("keydown", key, true);
    document.documentElement.style.cursor = "crosshair";
    return () => {
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("click", pick, true);
      document.removeEventListener("keydown", key, true);
      document.documentElement.style.cursor = "";
    };
  }, [pointing, show]);

  const ready = text.trim() !== "";

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${styles.button} ${className ?? ""}`}
        aria-label="Ask"
        title="Ask"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? hide() : show())}
      >
        <Sparkles aria-hidden="true" />
      </button>
      <div
        ref={box}
        id={id}
        popover="manual"
        className={styles.box}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          hide();
          button.current?.focus();
        }}
      >
        <form
          className={styles.form}
          aria-label="Ask"
          onSubmit={(event) => {
            event.preventDefault();
            setNote(searchPage(text.trim()) ? null : "This page has no search yet.");
          }}
        >
          {target ? (
            <span className={styles.target}>
              <MousePointerClick aria-hidden="true" />
              <span title={target}>{target}</span>
              <button type="button" aria-label={`Stop pointing at ${target}`} onClick={() => setTarget(null)}>
                <X aria-hidden="true" />
              </button>
            </span>
          ) : null}
          <input
            ref={input}
            className={styles.input}
            type="text"
            placeholder="Ask anything"
            aria-label="Ask anything"
            autoComplete="off"
            enterKeyHint="search"
            value={text}
            onChange={(event) => {
              setText(event.currentTarget.value);
              setNote(null);
            }}
          />
          {note ? (
            <p className={styles.note} role="status">
              {note}
            </p>
          ) : null}
          <button
            type="button"
            className={styles.tool}
            onClick={() => {
              hide();
              onOpen?.();
              setPointing(true);
            }}
            // The icon alone; the name shows on hover (owner, 2026-12-24).
            aria-label="Point at something"
            title="Point at something"
          >
            <MousePointerClick aria-hidden="true" />
          </button>
          <button type="button" className={styles.tool} onClick={hide} aria-label="Hide" title="Hide">
            <EyeOff aria-hidden="true" />
          </button>
          <button type="submit" className={styles.send} aria-label="Send" disabled={!ready}>
            Enter
            <CornerDownLeft aria-hidden="true" />
          </button>
        </form>
      </div>
      {pointing
        ? createPortal(
            <>
              {hover ? <div className={styles.pick} style={hover} aria-hidden="true" /> : null}
              <div ref={hint} className={styles.pickHint} role="status">
                {matchMedia("(pointer: coarse)").matches ? "Tap something on the page" : "Click something on the page"}
                <button type="button">Cancel</button>
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  );
}
