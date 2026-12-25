"use client";

import { createContext, use, useEffect } from "react";
import { CustomerFeed, type TillParts } from "@/lib/pos/customer-screen";

/** The till's line to the customer's screen (ADR-111). */
export const CustomerFeedContext = createContext<CustomerFeed>(new CustomerFeed());

/** Says one part of what the customer sees, for as long as the component stands. */
export function useCustomerPart<K extends "totals" | "earlier" | "paying">(part: K, value: TillParts[K]) {
  const feed = use(CustomerFeedContext);
  // On every render: the feed sends only what is new.
  useEffect(() => feed.set(part, value));
  useEffect(() => () => feed.set(part, null), [feed, part]);
}
