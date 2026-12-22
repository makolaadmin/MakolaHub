"use client";

import { ErrorScreen, type ErrorBoundaryProps } from "@/components/not-found/ErrorScreen";

/** A page of this app failed to render or load its data. */
export default function StoreError(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} brand="Makola Store" homeLabel="Back to the store" />;
}
