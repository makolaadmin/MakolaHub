"use client";

import { ErrorScreen, type ErrorBoundaryProps } from "@/components/not-found/ErrorScreen";

/** A page of this app failed to render or load its data. */
export default function PosError(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} brand="Makola POS" homeLabel="Back to the register" />;
}
