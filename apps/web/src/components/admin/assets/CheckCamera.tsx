"use client";

import { useEffect, useRef, useState } from "react";
import { SeenLabels } from "@/lib/admin/asset-checks";
import { openLabelReader, type CodeKind, type LabelReader } from "@/lib/admin/asset-check-reader";
import styles from "./checks.module.css";

/**
 * The camera of a room check (ADR-128): the back camera, read a few times a second; a label
 * counts when it comes into view (`SeenLabels`). The reader is the browser's own where it
 * reads QR codes, else the WebAssembly one; `data-reader` says which (for the tests).
 */
export function CheckCamera({
  onLabel,
  reads = "label",
}: {
  onLabel: (code: string) => void;
  /** The stock tablet reads barcodes with it (ADR-156). */
  reads?: CodeKind;
}) {
  const instead = reads === "label" ? "Type the label instead." : "Search for the item instead.";
  const video = useRef<HTMLVideoElement>(null);
  const report = useRef(onLabel);
  const [reader, setReader] = useState<LabelReader["kind"] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    report.current = onLabel;
  }, [onLabel]);

  useEffect(() => {
    let live = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const seen = new SeenLabels();

    const stop = () => {
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem(`No camera here. ${instead}`);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
        });
      } catch (error) {
        if (!live) return;
        const refused = error instanceof DOMException && error.name === "NotAllowedError";
        setProblem(
          refused ? `The camera is not allowed. Allow it in the browser. ${instead}` : `No camera here. ${instead}`,
        );
        return;
      }
      const el = video.current;
      if (!live || !el) return stop();
      el.srcObject = stream;
      await el.play().catch(() => undefined);
      let opened: LabelReader;
      try {
        opened = await openLabelReader(reads);
      } catch {
        if (live) setProblem(`The reader could not start. ${instead}`);
        return stop();
      }
      if (!live) return stop();
      setReader(opened.kind);
      const every = opened.kind === "native" ? 150 : 250;
      const tick = async () => {
        if (!live) return;
        if (el.readyState >= 2) {
          try {
            for (const code of seen.frame(await opened.read(el), performance.now())) report.current(code);
          } catch {
            // One unreadable frame is not a problem; the next one is read.
          }
        }
        timer = setTimeout(tick, every);
      };
      void tick();
    })();

    return () => {
      live = false;
      stop();
    };
  }, [reads, instead]);

  return (
    <div className={styles.camera} data-reader={reader ?? undefined} data-reads={reads}>
      {problem ? (
        <p className={styles.cameraProblem}>{problem}</p>
      ) : (
        <>
          <video ref={video} className={styles.video} playsInline muted aria-label="Camera" />
          <span className={styles.frame} aria-hidden="true" />
        </>
      )}
    </div>
  );
}
