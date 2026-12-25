"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, FileUp, RotateCw } from "lucide-react";
import { Button } from "@makola/ui";
import { cleanPage, findPage, flatten, turnPage, wholeOf, type Pixels, type Quad } from "@/lib/admin/paper-scan";
import styles from "./receive.module.css";

/** A scanned page, or a PDF, ready to send; `url` shows it (none for a PDF). */
export interface InvoicePage {
  readonly file: File;
  readonly url: string | null;
}

/** Enough to find a page's edges several times a second. */
const LOOK_EDGE = 320;
const PHOTO_EDGE = 3200;

function draw(source: CanvasImageSource, width: number, height: number, longest: number): Pixels {
  const scale = Math.min(1, longest / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** The page's corners, in the source's own pixels. */
function lookFor(source: CanvasImageSource, width: number, height: number): Quad | null {
  const small = draw(source, width, height, LOOK_EDGE);
  const by = width / small.width;
  return (findPage(small)?.map((p) => ({ x: p.x * by, y: p.y * by })) as unknown as Quad | undefined) ?? null;
}

async function toFile(pixels: Pixels): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const image = new ImageData(pixels.width, pixels.height);
  image.data.set(pixels.data);
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error("no picture");
  return new File([blob], "invoice.jpg", { type: "image/jpeg" });
}

/** Lets "Working…" show before the pixels take the device. */
const breathe = () => new Promise((done) => setTimeout(done, 30));

interface Shot {
  readonly photo: Pixels;
  readonly corners: Quad | null;
  readonly turns: number;
  /** As photographed, when the clean page went wrong. */
  readonly plain: boolean;
}

/**
 * Scans an invoice with the device's camera (ADR-112), as the owner's IBMS does: the page is
 * found in view, pulled straight and cleaned, one page after another. Without a camera, or
 * when it may not be used, a photo or a PDF is chosen instead. It gives the body and the
 * buttons for the panel it is opened from, so no window opens over another (owner, 2026-12-24).
 */
export function useInvoiceScanner({
  number,
  most,
  onPage,
  onClose,
}: {
  /** The number of the page scanned next, and of the last there may be. */
  number: number;
  most: number;
  onPage: (page: InvoicePage) => void;
  onClose: () => void;
}): { body: ReactNode; footer: ReactNode; close: () => void } {
  const [shot, setShot] = useState<Shot | null>(null);
  const [page, setPage] = useState<InvoicePage | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The camera, once it shows a picture. */
  const [camera, setCamera] = useState<HTMLVideoElement | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  /** Goes up when the scanner is left: a photo still being worked on is then dropped. */
  const visit = useRef(0);

  const work = async (job: (left: () => boolean) => Promise<void>) => {
    const mine = visit.current;
    const left = () => visit.current !== mine;
    setWorking(true);
    setProblem(null);
    await breathe();
    try {
      await job(left);
    } catch {
      if (!left()) setProblem("This photo could not be read. Take it again.");
    }
    if (!left()) setWorking(false);
  };
  const develop = async (next: Shot, left: () => boolean) => {
    let pixels = next.photo;
    if (!next.plain) pixels = cleanPage(flatten(pixels, next.corners ?? wholeOf(pixels)));
    else pixels = flatten(pixels, wholeOf(pixels));
    for (let i = 0; i < next.turns; i++) pixels = turnPage(pixels);
    const file = await toFile(pixels);
    if (left()) return;
    if (page?.url) URL.revokeObjectURL(page.url);
    setShot(next);
    setPage({ file, url: URL.createObjectURL(file) });
  };
  const take = async (source: CanvasImageSource, width: number, height: number, left: () => boolean) => {
    const photo = draw(source, width, height, PHOTO_EDGE);
    const by = photo.width / width;
    const corners = lookFor(source, width, height)?.map((p) => ({ x: p.x * by, y: p.y * by })) as unknown as
      Quad | undefined;
    await develop({ photo, corners: corners ?? null, turns: 0, plain: false }, left);
  };
  /** Back to the camera. */
  const clear = () => {
    setPage(null);
    setShot(null);
    setCamera(null);
    setProblem(null);
  };
  const leave = () => {
    visit.current++;
    setWorking(false);
    clear();
    onClose();
  };
  const close = () => {
    if (page?.url) URL.revokeObjectURL(page.url);
    leave();
  };
  const choose = (file: File | undefined) => {
    if (!file) return;
    if (file.type === "application/pdf") {
      onPage({ file, url: null });
      return leave();
    }
    void work(async (left) => {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      await take(bitmap, bitmap.width, bitmap.height, left);
      bitmap.close();
    });
  };

  const footer =
    page && shot ? (
      <>
        <Button
          disabled={working}
          onClick={() => {
            if (page.url) URL.revokeObjectURL(page.url);
            clear();
          }}
        >
          Take again
        </Button>
        <Button
          disabled={working || number >= most}
          onClick={() => {
            onPage(page);
            clear();
          }}
        >
          Next page
        </Button>
        <Button
          variant="primary"
          disabled={working}
          onClick={() => {
            onPage(page);
            leave();
          }}
        >
          Use scan
        </Button>
      </>
    ) : (
      <>
        <Button className={styles.back} onClick={close}>
          Back
        </Button>
        <Button disabled={working} onClick={() => chooser.current?.click()}>
          <FileUp size={16} aria-hidden="true" />
          Choose a file
        </Button>
        <Button
          variant="primary"
          disabled={!camera || working}
          onClick={() => {
            if (camera) void work((left) => take(camera, camera.videoWidth, camera.videoHeight, left));
          }}
        >
          <Camera size={16} aria-hidden="true" />
          Scan
        </Button>
      </>
    );

  const body = (
    <>
      <input
        ref={chooser}
        type="file"
        hidden
        aria-label="Invoice file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <div className={styles.stage} aria-busy={working || undefined}>
        {page?.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser
          <img src={page.url} alt={`Page ${number}`} />
        ) : (
          <Viewfinder onReady={setCamera} />
        )}
        {working ? (
          <p className={styles.working} role="status">
            Working…
          </p>
        ) : null}
      </div>
      <div className={styles.tools}>
        {problem ? (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        ) : page && shot ? (
          <>
            <Button
              size="sm"
              disabled={working}
              onClick={() => void work((left) => develop({ ...shot, plain: !shot.plain }, left))}
            >
              {shot.plain ? "Clean it" : "As photographed"}
            </Button>
            <Button
              size="sm"
              disabled={working}
              onClick={() => void work((left) => develop({ ...shot, turns: (shot.turns + 1) % 4 }, left))}
            >
              <RotateCw size={16} aria-hidden="true" />
              Turn
            </Button>
          </>
        ) : null}
      </div>
    </>
  );
  return { body, footer, close };
}

/** The camera, with the page it sees marked. */
function Viewfinder({ onReady }: { onReady: (camera: HTMLVideoElement) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [corners, setCorners] = useState<Quad | null>(null);
  // Browsers give the camera only to https (and this computer's own address).
  const [blocked, setBlocked] = useState<string | null>(() =>
    window.isSecureContext && "mediaDevices" in navigator ? null : "No camera here. Choose a photo or a PDF.",
  );
  const tell = useRef(onReady);
  useEffect(() => {
    tell.current = onReady;
  });

  useEffect(() => {
    if (!window.isSecureContext || !("mediaDevices" in navigator)) return;
    let live = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    const watch = () => {
      const el = video.current;
      if (!live || !el) return;
      if (el.videoWidth > 0 && !document.hidden) {
        const { videoWidth: width, videoHeight: height } = el;
        setFrame((was) => (was.width === width && was.height === height ? was : { width, height }));
        setCorners(lookFor(el, width, height));
        tell.current(el);
      }
      timer = setTimeout(watch, 180);
    };
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } },
      })
      .then(async (opened) => {
        stream = opened;
        const el = video.current;
        if (!live || !el) return stop();
        el.srcObject = opened;
        await el.play().catch(() => undefined);
        watch();
      })
      .catch((error: unknown) => {
        if (!live) return;
        const refused = error instanceof DOMException && error.name === "NotAllowedError";
        setBlocked(
          refused
            ? "The camera is not allowed. Allow it in the browser, or choose a photo or a PDF."
            : "No camera here. Choose a photo or a PDF.",
        );
      });
    return () => {
      live = false;
      stop();
    };
  }, []);

  if (blocked) return <p className={styles.blocked}>{blocked}</p>;
  return (
    <>
      <video ref={video} muted playsInline aria-label="Camera" />
      {corners && frame.width ? (
        <svg viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true">
          <polygon points={corners.map((p) => `${p.x},${p.y}`).join(" ")} strokeWidth={frame.width / 200} />
        </svg>
      ) : null}
    </>
  );
}
