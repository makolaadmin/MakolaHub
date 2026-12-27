"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { QrCode } from "lucide-react";
import { Button } from "@makola/ui";
import { saveZelleCode } from "@/lib/admin/outlet-settings-actions";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import styles from "./settings.module.css";

/** The code a customer scans on the till's second screen (ADR-111). It is saved at once. */
export function ZelleCode({
  locationId,
  code,
  flash,
}: {
  locationId: string;
  code: string | null;
  flash: (message: string, tone?: "bad") => void;
}) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const save = (picture: File | null) =>
    start(async () => {
      let form: FormData | null = null;
      if (picture) {
        form = new FormData();
        form.set("code", picture);
        form = await fitPhotos(form, "payCode");
        if (!form) return flash(PICTURE_UNREADABLE, "bad");
      }
      const saved = await saveZelleCode(locationId, form);
      if (!saved.ok) return flash(saved.error ?? "Something went wrong.", "bad");
      flash(picture ? "Zelle code saved." : "Zelle code removed.");
      router.refresh();
    });

  return (
    <section className={styles.card} aria-labelledby="zelle-title">
      <div className={styles.cardHead}>
        <h2 id="zelle-title">Zelle code</h2>
      </div>
      <div className={`${styles.block} ${styles.zelle}`}>
        {code ? (
          // A picture in the page itself: there is no file to fetch or resize.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={code} alt="The shop's Zelle code" width={96} height={96} />
        ) : (
          <span aria-hidden="true">
            <QrCode />
          </span>
        )}
        <div>
          <Button pending={pending} onClick={() => file.current?.click()}>
            {code ? "Replace" : "Upload"}
          </Button>
          {code ? (
            <Button variant="ghost" disabled={pending} onClick={() => save(null)}>
              Remove
            </Button>
          ) : null}
        </div>
        <input
          ref={file}
          type="file"
          hidden
          aria-label="Zelle code picture"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const picture = event.target.files?.[0];
            event.target.value = "";
            if (picture) save(picture);
          }}
        />
      </div>
    </section>
  );
}
