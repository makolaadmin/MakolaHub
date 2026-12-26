"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { PriceFilter } from "@/lib/catalogue/store-shop";
import styles from "./store.module.css";

type Range = readonly [number, number];
interface Drag {
  /** The end that stays put: the dragged one may pass it, and the two then change places. */
  readonly anchor: number;
  /** Where the dragged handle is, exactly under the pointer and between steps. */
  readonly point: number;
  /** How far from the handle's middle it was taken, so it does not jump to the pointer. */
  readonly grab: number;
  readonly moving: boolean;
}

/** Half a handle and a little more: a press this near takes the handle, farther sends it there. */
const REACH = 18;

const amount = (dollars: number) => `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
const inOrder = (a: number, b: number): Range => (a < b ? [a, b] : [b, a]);

/**
 * The price filter as one line with two handles, from $0 to the shelf's dearest. A
 * handle glides with the pointer and settles on the nearest step when it is let go,
 * which is when the shelf changes. The two range inputs underneath serve the keyboard
 * and screen readers.
 */
export function PriceRange({
  max,
  value,
  onChange,
}: {
  max: number;
  value: PriceFilter | null;
  /** `settling`: more changes may follow at once (an arrow key held down). */
  onChange: (next: PriceFilter | null, settling: boolean) => void;
}) {
  const line = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // Nothing glides until someone uses it, so the handles never slide about while the page loads.
  const [used, setUsed] = useState(false);
  // Whether a press has been seen here: a drag that comes without one began before the page was ready.
  const pressed = useRef(false);
  useEffect(() => {
    const seen = () => {
      pressed.current = true;
    };
    window.addEventListener("pointerdown", seen, { capture: true, once: true });
    return () => window.removeEventListener("pointerdown", seen, { capture: true });
  }, []);
  const step = max <= 20 ? 0.25 : max <= 100 ? 0.5 : 1;

  /** What a drag would choose: the nearest step, never both handles on one price. */
  const settled = ({ anchor, point }: Drag): Range => {
    let to = Math.round(point / step) * step;
    if (to === anchor) to = anchor > 0 && (point < anchor || anchor >= max) ? anchor - step : anchor + step;
    return inOrder(anchor, to);
  };

  const high = Math.min(value?.max ?? max, max);
  const chosen: Range = [Math.min(value?.min ?? 0, high), high];
  const [lo, hi] = drag ? settled(drag) : chosen;
  const [left, right] = drag ? inOrder(drag.anchor, drag.point) : chosen;

  // The right end means "no upper limit".
  const send = ([from, to]: Range, settling = false) => {
    setUsed(true);
    onChange(from <= 0 && to >= max ? null : { min: Math.max(0, from), max: to >= max ? null : to }, settling);
  };

  const within = (dollars: number) => Math.min(max, Math.max(0, dollars));
  const pointer = (event: PointerEvent) => {
    const box = line.current!.getBoundingClientRect();
    return { at: ((event.clientX - box.left) / box.width) * max, reach: (REACH / box.width) * max };
  };

  return (
    <div
      className={styles.range}
      data-held={drag ? "" : undefined}
      data-used={used || undefined}
      data-moving={drag?.moving ? "" : undefined}
      style={{ "--lo": left / max, "--hi": right / max } as CSSProperties}
    >
      <div
        className={styles.rangeHit}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setUsed(true);
          const { at, reach } = pointer(event);
          const [taken, anchor] = Math.abs(at - lo) < Math.abs(at - hi) ? [lo, hi] : [hi, lo];
          const near = Math.abs(at - taken) <= reach;
          setDrag({ anchor, point: near ? taken : within(at), grab: near ? at - taken : 0, moving: false });
        }}
        onPointerMove={(event) => {
          if (!drag) {
            // Taken hold of before the page was ready: carry on from here. Which way it goes says
            // which handle it is, as at the start each can only go inwards.
            if (pressed.current || event.buttons !== 1 || !event.isPrimary || event.movementX === 0) return;
            pressed.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            setDrag({
              anchor: event.movementX < 0 ? lo : hi,
              point: within(pointer(event).at),
              grab: 0,
              moving: false,
            });
            setUsed(true);
            return;
          }
          setDrag({ ...drag, point: within(pointer(event).at - drag.grab), moving: true });
        }}
        onPointerUp={() => {
          if (!drag) return;
          setDrag(null);
          send(settled(drag));
        }}
        // The finger was scrolling the page: nothing was chosen.
        onPointerCancel={() => setDrag(null)}
      >
        <div ref={line} className={styles.rangeLine}>
          <span className={styles.rangeFill} aria-hidden="true" />
          <input
            type="range"
            aria-label="Lowest price"
            aria-valuetext={amount(lo)}
            min={0}
            max={max}
            step={step}
            value={lo}
            onChange={(event) => send([Math.max(0, Math.min(Number(event.target.value), hi - step)), hi], true)}
          />
          <span className={styles.rangeThumb} data-end="lo" aria-hidden="true" />
          <input
            type="range"
            aria-label="Highest price"
            aria-valuetext={amount(hi)}
            min={0}
            max={max}
            step={step}
            value={hi}
            onChange={(event) => send([lo, Math.min(max, Math.max(Number(event.target.value), lo + step))], true)}
          />
          <span className={styles.rangeThumb} data-end="hi" aria-hidden="true" />
        </div>
      </div>
      <p className={styles.rangeEnds} aria-hidden="true">
        <span>{amount(lo)}</span>
        <span>{amount(hi)}</span>
      </p>
    </div>
  );
}
