"use client";

import { ErrorScreen, type ErrorBoundaryProps } from "@/components/not-found/ErrorScreen";

/** A page of this app failed to render or load its data. */
export default function KitchenError(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} brand="Makola Kitchen" homeLabel="Back to the menu" />;
}
