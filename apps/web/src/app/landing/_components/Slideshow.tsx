"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pause, Play } from "lucide-react";
import type { Transition } from "@/lib/landing/landing";
import { Photo } from "./Photo";
import styles from "../landing.module.css";

/**
 * One photo, or several that follow one another (ADR-149): the transition and the time each stays
 * are set in Admin. Only the first is in the page; the rest come after it has loaded, and none is
 * shown before it is there. A visitor can pause it and go to any photo (WCAG 2.2.2); with reduced
 * motion, or in a tab nobody looks at, it does not move by itself.
 */
export function Slideshow({
  photos,
  transition,
  seconds,
  alt = "",
  sizes,
  first = false,
}: {
  photos: readonly string[];
  transition: Transition;
  seconds: number;
  alt?: string;
  sizes: string;
  first?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [{ now, before }, setShown] = useState<{ now: number; before: number | null }>({ now: 0, before: null });
  const [all, setAll] = useState(false);
  const [paused, setPaused] = useState(false);
  const count = photos.length;
  const current = now < count ? now : 0;
  const go = (to: number) => setShown((s) => (s.now === to ? s : { now: to, before: s.now }));

  // In the editor, another transition is shown at once.
  const [drawn, setDrawn] = useState(transition);
  if (drawn !== transition) {
    setDrawn(transition);
    if (all && count > 1) go((current + 1) % count);
  }

  useEffect(() => {
    if (count < 2) return;
    let timer: ReturnType<typeof setTimeout>;
    const load = () => (timer = setTimeout(() => setAll(true), 0));
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", load);
    };
  }, [count]);

  useEffect(() => {
    if (count < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = (current + 1) % count;
    // Asked again each time, so a photo still on its way is waited for.
    const timer = setInterval(() => {
      const image = frame.current?.children[next]?.querySelector("img");
      if (!document.hidden && image && image.naturalWidth > 0) setShown({ now: next, before: current });
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [count, current, paused, seconds]);

  return (
    <>
      <div
        ref={frame}
        className={styles.slides}
        data-transition={transition}
        style={{ "--slide-stay": `${seconds + 2}s` } as CSSProperties}
      >
        {(all ? photos : photos.slice(0, 1)).map((src, i) => (
          <div
            key={src}
            className={styles.slide}
            data-slide={i === current ? "now" : i === before ? "before" : undefined}
            data-moved={before === null ? undefined : ""}
          >
            <Photo src={src} alt={i === current ? alt : ""} sizes={sizes} first={first && i === 0} />
          </div>
        ))}
      </div>
      {count > 1 ? (
        <div className={styles.slideControls} role="group" aria-label="Photos">
          {photos.map((src, i) => (
            <button
              key={src}
              type="button"
              className={styles.slideDot}
              aria-label={`Photo ${i + 1} of ${count}`}
              aria-current={i === current ? "true" : undefined}
              onClick={() => go(i)}
            />
          ))}
          <button
            type="button"
            className={styles.slidePause}
            aria-label={paused ? "Play the photos" : "Pause the photos"}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          </button>
        </div>
      ) : null}
    </>
  );
}
