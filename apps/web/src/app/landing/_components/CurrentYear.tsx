"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;
const browserYear = () => new Date().getFullYear();

/**
 * The copyright year. The server renders the year the page was built; the
 * browser reads its own clock while hydrating, so a page built in December
 * still shows the right year in January.
 */
export function CurrentYear({ initial }: { initial: number }) {
  const year = useSyncExternalStore(subscribe, browserYear, () => initial);
  return <>{year}</>;
}
