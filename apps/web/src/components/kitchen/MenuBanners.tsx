"use client";

import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { MenuBanner } from "@/lib/catalogue/catalogue";
import styles from "./banners.module.css";

const ROTATE_MS = 7000;

interface Props {
  banners: readonly MenuBanner[];
  /** Opens a dish (by offering) or a category (by slug); false when it is not on the menu. */
  onOpen: (banner: MenuBanner) => void;
  canOpen: (banner: MenuBanner) => boolean;
}

/**
 * Up to three banners above the dishes (ADR-079): a headline, a line of text, an
 * optional photo and one button to a dish or a category. They turn every seven
 * seconds, stop while hovered or focused, and can be paused; with reduced motion
 * they do not turn by themselves.
 */
export function MenuBanners({ banners, onOpen, canOpen }: Props) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const count = banners.length;

  useEffect(() => {
    if (count < 2 || paused || held) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [count, paused, held]);

  if (count === 0) return null;
  const current = Math.min(index, count - 1);

  return (
    <section
      className={styles.carousel}
      aria-roledescription="carousel"
      aria-label="What's on"
      data-photo={banners[current]?.imageUrl ? "" : undefined}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeld(false);
      }}
    >
      <div className={styles.track} style={{ transform: `translateX(-${current * 100}%)` }}>
        {banners.map((banner, i) => (
          <div
            key={banner.id}
            className={styles.slide}
            data-photo={banner.imageUrl ? "" : undefined}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            aria-hidden={i === current ? undefined : true}
            inert={i !== current}
          >
            {banner.imageUrl ? (
              // Banner photos are processed on upload (1600px WebP).
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.photo} src={banner.imageUrl} alt="" width={1600} height={500} />
            ) : null}
            <div className={styles.copy}>
              <h2 className={styles.title}>{banner.title}</h2>
              {banner.body ? <p className={styles.body}>{banner.body}</p> : null}
              {banner.buttonLabel && canOpen(banner) ? (
                <button type="button" className={styles.button} onClick={() => onOpen(banner)}>
                  {banner.buttonLabel}
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      {count > 1 ? (
        <div className={styles.controls}>
          {banners.map((banner, i) => (
            <button
              key={banner.id}
              type="button"
              className={styles.dot}
              aria-label={`Show banner ${i + 1}: ${banner.title}`}
              aria-current={i === current ? "true" : undefined}
              onClick={() => setIndex(i)}
            />
          ))}
          <button
            type="button"
            className={styles.pause}
            aria-label={paused ? "Play banners" : "Pause banners"}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          </button>
        </div>
      ) : null}
    </section>
  );
}
