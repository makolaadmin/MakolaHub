"use client";

import { useEffect, useRef } from "react";

interface Props {
  className: string;
  /** Added when the browser picks a source that is not pre-processed (gets the CSS filter). */
  rawClassName: string;
  sources: ReadonlyArray<{ src: string; type: string; media?: string; needsFilter?: boolean }>;
}

/**
 * Decorative background video over the poster image (page.tsx). The poster paints
 * first; the video is fetched only after the page has loaded, so it never competes
 * with the poster, fonts or scripts. Until its first frame, and for good if it
 * cannot play, the element is transparent and the poster shows (UI_UX §2.3).
 * React does not always serialise `muted`, and browsers only autoplay muted
 * video, so it is set here before playing.
 */
export function HeroVideo({ className, rawClassName, sources }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const raw = new Set(sources.filter((s) => s.needsFilter).map((s) => new URL(s.src, location.href).href));
    const onSource = () => video.classList.toggle(rawClassName, raw.has(video.currentSrc));
    video.addEventListener("loadedmetadata", onSource);
    const start = () => {
      video.muted = true;
      video.preload = "auto";
      void video.play().catch(() => undefined);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      video.removeEventListener("loadedmetadata", onSource);
    };
  }, [rawClassName, sources]);

  return (
    <video ref={ref} className={className} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1}>
      {sources.map((source) => (
        <source key={source.src} src={source.src} type={source.type} media={source.media} />
      ))}
    </video>
  );
}
