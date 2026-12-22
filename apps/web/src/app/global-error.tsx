"use client";

import "@makola/ui/tokens/base.css";
import { ErrorScreen, type ErrorBoundaryProps } from "@/components/not-found/ErrorScreen";

/** A failure in an app's own layout: this replaces the whole document. */
export default function GlobalError(props: ErrorBoundaryProps) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong</title>
        <ErrorScreen {...props} brand="Makola Marketplace" homeLabel="Back to home" />
      </body>
    </html>
  );
}
